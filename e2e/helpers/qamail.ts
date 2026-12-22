import type { Email } from './mailhog'

/**
 * Reads real mail through Vocdoni's own catch-all inbox (E2E_INBOX=qamail): Cloudflare Email Routing hands every
 * `*@qa.vocdoni.net` to the qa-mail Worker (vocdoni-infra cloudflare/qa-mail), which keeps it for 24 h. Any address
 * works without creating it first; reading needs QA_MAIL_READ_TOKEN.
 */

const QA_MAIL_URL = (process.env.QA_MAIL_URL || 'https://qa-mail.cloud-ec4.workers.dev').replace(/\/$/, '')
const QA_MAIL_DOMAIN = 'qa.vocdoni.net'

type QamailMessage = { id: string; to: string; subject: string; receivedAt: string; text: string }

/** A fresh address `<prefix>-<random>@qa.vocdoni.net`. */
export const createQamailAddress = (prefix: string): string => {
  const local = `${prefix}-${Math.random().toString(36).slice(2, 8)}`.toLowerCase().replace(/[^a-z0-9.-]/g, '-')
  return `${local}@${QA_MAIL_DOMAIN}`
}

/** Every message in `address`'s inbox, newest first, with its plain-text body. */
export const qamailInbox = async (address: string): Promise<Email[]> => {
  const token = process.env.QA_MAIL_READ_TOKEN
  if (!token) throw new Error('QA_MAIL_READ_TOKEN is not set: E2E_INBOX=qamail reads the inbox with it')
  const response = await fetch(`${QA_MAIL_URL}/inbox/${encodeURIComponent(address)}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!response.ok) throw new Error(`qa-mail GET ${address} failed: ${response.status} ${await response.text()}`)
  const messages = (await response.json()) as QamailMessage[]
  return messages
    .map((message) => ({
      id: message.id,
      subject: message.subject,
      to: [message.to],
      body: message.text,
      createdAt: new Date(message.receivedAt),
    }))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
}
