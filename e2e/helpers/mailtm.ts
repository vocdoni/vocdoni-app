import { createHash } from 'node:crypto'
import type { Email } from './mailhog'

/**
 * Reads real mail through mail.tm's public API (https://docs.mail.tm), for runs against a deployed environment
 * (E2E_INBOX=mailtm). Each address is its own account, created before anything is sent to it: mail.tm drops mail to an
 * address it does not know.
 */

const MAILTM_URL = (process.env.MAILTM_URL || 'https://api.mail.tm').replace(/\/$/, '')

// mail.tm allows about 8 requests per second per IP: requests go out one at a time, spaced, and back off on 429.
const MIN_SPACING_MS = 200
const MAX_ATTEMPTS = 6
let queue: Promise<unknown> = Promise.resolve()
let lastRequestAt = 0

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const send = async (path: string, init: RequestInit = {}, token?: string): Promise<Response> => {
  for (let attempt = 1; ; attempt++) {
    await sleep(Math.max(0, lastRequestAt + MIN_SPACING_MS - Date.now()))
    lastRequestAt = Date.now()
    const response = await fetch(`${MAILTM_URL}${path}`, {
      ...init,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    })
    if (response.status !== 429 || attempt >= MAX_ATTEMPTS) return response
    const retryAfter = Number(response.headers.get('retry-after'))
    await sleep(retryAfter > 0 ? retryAfter * 1000 : 1000 * 2 ** (attempt - 1))
  }
}

const request = <T>(path: string, init?: RequestInit, token?: string): Promise<T> => {
  const run = queue.then(async () => {
    const response = await send(path, init, token)
    if (!response.ok) {
      throw new Error(`mail.tm ${init?.method ?? 'GET'} ${path} failed: ${response.status} ${await response.text()}`)
    }
    return (response.status === 204 ? undefined : await response.json()) as T
  })
  queue = run.catch(() => undefined)
  return run
}

/** Collections come as a JSON-LD `hydra:member` or a plain array, depending on the Accept header the server honours. */
const members = <T>(data: T[] | { 'hydra:member'?: T[] }): T[] =>
  Array.isArray(data) ? data : (data['hydra:member'] ?? [])

/**
 * Derived from the run's secret (set by playwright.config.ts), so a worker restarted after a failure can sign in to
 * the mailboxes an earlier test created without anything stored on disk.
 */
const passwordFor = (address: string): string => {
  const secret = process.env.E2E_MAILTM_SECRET
  if (!secret) throw new Error('E2E_MAILTM_SECRET is not set: run through playwright.config.ts with E2E_REMOTE=1')
  return createHash('sha256').update(`${secret}:${address}`).digest('hex').slice(0, 32)
}

let domain: string | undefined
const tokens = new Map<string, string>()

/** Creates a mailbox `<prefix>-<random>@<mail.tm domain>` and returns its address. */
export const createMailtmAddress = async (prefix: string): Promise<string> => {
  if (!domain) {
    const domains = members(
      await request<
        { domain: string; isActive: boolean }[] | { 'hydra:member'?: { domain: string; isActive: boolean }[] }
      >('/domains')
    )
    domain = domains.find((entry) => entry.isActive)?.domain
    if (!domain) throw new Error('mail.tm offers no active domain')
  }
  const local = `${prefix}-${Math.random().toString(36).slice(2, 8)}`.toLowerCase().replace(/[^a-z0-9.-]/g, '-')
  const address = `${local}@${domain}`
  await request('/accounts', { method: 'POST', body: JSON.stringify({ address, password: passwordFor(address) }) })
  return address
}

const tokenFor = async (address: string): Promise<string> => {
  const known = tokens.get(address)
  if (known) return known
  const { token } = await request<{ token: string }>('/token', {
    method: 'POST',
    body: JSON.stringify({ address, password: passwordFor(address) }),
  })
  tokens.set(address, token)
  return token
}

type MailtmMessage = {
  id: string
  subject: string
  to: { address: string }[]
  createdAt: string
}

// A message never changes once delivered, so each body is fetched once.
const bodies = new Map<string, string>()

/** Every message in `address`'s mailbox, newest first, with its plain-text body. */
export const mailtmInbox = async (address: string): Promise<Email[]> => {
  const token = await tokenFor(address)
  const list = members(await request<MailtmMessage[] | { 'hydra:member'?: MailtmMessage[] }>('/messages', {}, token))
  const emails: Email[] = []
  for (const message of list) {
    let body = bodies.get(message.id)
    if (body === undefined) {
      body = (await request<{ text?: string }>(`/messages/${message.id}`, {}, token)).text ?? ''
      bodies.set(message.id, body)
    }
    emails.push({
      id: message.id,
      subject: message.subject,
      to: message.to.map((recipient) => recipient.address),
      body,
      createdAt: new Date(message.createdAt),
    })
  }
  return emails.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
}
