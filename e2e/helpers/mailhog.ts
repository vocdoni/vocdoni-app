import { uniqueEmail } from './data'
import { createMailtmAddress, mailtmInbox } from './mailtm'
import { createQamailAddress, qamailInbox } from './qamail'

/**
 * Reads the emails the saas-backend sends, out of the MailHog inbox the
 * integration stack runs (integration/docker-compose.ci.yml), or out of
 * real inboxes on a deployed environment: E2E_INBOX=qamail (qamail.ts) or
 * E2E_INBOX=mailtm (mailtm.ts).
 *
 * This is the piece the whole suite exists for: OTP codes and verification
 * links are invisible in dev and unassertable in CI without it. The same inbox
 * is browsable by a human at http://localhost:8025 while the stack is up.
 */

const MAILHOG_URL = (
  process.env.MAILHOG_URL || `http://localhost:${process.env.INTEGRATION_MAILHOG_PORT || 8025}`
).replace(/\/$/, '')

/**
 * Subjects the backend sends, from saas-backend/assets/mail/i18n/en.yaml. A list matches any
 * entry: code mails also match the subject environments on an older backend still send.
 */
export const MailSubjects = {
  /** Account signup verification. Body: `Your Vocdoni verification code is: <code>`. */
  accountVerification: ['is your Vocdoni verification code', 'Verify your Vocdoni account'],
  /**
   * CSP 2FA challenge, `<code> is your code to vote at <organization>`; the body
   * carries the code on a line of its own.
   */
  twoFactorChallenge: ['is your code to vote at', 'Your code to vote at'],
  passwordReset: 'Reset your Vocdoni password',
  organizationInvite: "You've been invited to manage",
  /** Sent to the admin who ran a memberbase import; the full subject adds the error count and the organization. */
  membersImport: 'Members import completed',
} as const

/** A subject substring, or a list of them any of which matches. */
export type SubjectPattern = string | readonly string[]

export const subjectMatches = (subject: string, pattern: SubjectPattern): boolean =>
  typeof pattern === 'string' ? subject.includes(pattern) : pattern.some((part) => subject.includes(part))

export type Email = {
  id: string
  subject: string
  to: string[]
  /** The `text/plain` MIME part, decoded — never the HTML one. */
  body: string
  createdAt: Date
}

type MailHogPart = {
  Headers?: Record<string, string[]>
  Body?: string
}

type MailHogMessage = {
  ID: string
  Created: string
  Content?: { Headers?: Record<string, string[]>; Body?: string }
  MIME?: { Parts?: MailHogPart[] } | null
}

/**
 * Decodes quoted-printable.
 *
 * The stack's mails currently arrive as `7bit`, so this is usually a no-op —
 * but transfer encoding is the mailer's choice and has bitten this exact code
 * path before. Keep it. The classic trap it guards against: QP encodes `=` as
 * `=3D`, so `code=843885` on the wire reads `code=3D843885`, and a naive
 * `/code=(\w+)/` silently captures `3D843885`. Match on prose, not on `=`.
 */
const decodeQuotedPrintable = (input: string): string =>
  input.replace(/=\r?\n/g, '').replace(/=([0-9A-Fa-f]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))

const headerValue = (headers: Record<string, string[]> | undefined, name: string): string => headers?.[name]?.[0] ?? ''

/**
 * The plain-text body, preferred over the raw multipart blob: the HTML part
 * repeats the code inside markup (and the subject inside `<title>`), so
 * regexing the whole message can match the wrong occurrence.
 */
const plainTextBody = (message: MailHogMessage): string => {
  const parts = message.MIME?.Parts ?? []
  const plain = parts.find((part) => headerValue(part.Headers, 'Content-Type').startsWith('text/plain'))
  const raw = plain?.Body ?? message.Content?.Body ?? ''
  return decodeQuotedPrintable(raw)
}

const toEmail = (message: MailHogMessage): Email => ({
  id: message.ID,
  subject: decodeQuotedPrintable(headerValue(message.Content?.Headers, 'Subject')),
  to: message.Content?.Headers?.To ?? [],
  body: plainTextBody(message),
  createdAt: new Date(message.Created),
})

const request = async <T>(path: string, init?: RequestInit): Promise<T> => {
  const response = await fetch(`${MAILHOG_URL}${path}`, init)
  if (!response.ok) {
    throw new Error(`MailHog ${init?.method ?? 'GET'} ${path} failed: ${response.status} ${await response.text()}`)
  }
  return response.status === 204 ? (undefined as T) : ((await response.json()) as T)
}

const inbox = process.env.E2E_INBOX
const useMailtm = inbox === 'mailtm'
// Real inboxes stamp mail with their own clock, which this machine's may run ahead of.
const remoteInbox = useMailtm || inbox === 'qamail'

/**
 * A fresh address the inbox can read. MailHog and qa-mail catch anything, so it is just a unique one; mail.tm needs
 * the mailbox created first.
 */
export const newMailbox = (prefix: string): Promise<string> => {
  if (useMailtm) return createMailtmAddress(prefix)
  return Promise.resolve(inbox === 'qamail' ? createQamailAddress(prefix) : uniqueEmail(prefix))
}

const mailhogInbox = async (recipient: string): Promise<Email[]> => {
  const data = await request<{ items?: MailHogMessage[] }>(
    `/api/v2/search?kind=to&query=${encodeURIComponent(recipient)}`
  )
  return (data.items ?? []).map(toEmail).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
}

/** Every message currently addressed to `recipient`, newest first. */
export const inboxFor = (recipient: string): Promise<Email[]> => {
  if (useMailtm) return mailtmInbox(recipient)
  return inbox === 'qamail' ? qamailInbox(recipient) : mailhogInbox(recipient)
}

export type WaitForEmailOptions = {
  /** Recipient address to search for. */
  to: string
  /** Substring(s) the subject must contain — how mail *kinds* are told apart. */
  subject: SubjectPattern
  /**
   * Ignore anything delivered at or before this instant. Pass the time taken
   * just before the action that triggers the mail, so a re-run of the same
   * flow for the same address (a resend, a retry) reads the NEW code and not
   * the stale one still sitting in the inbox.
   */
  since?: Date
  timeoutMs?: number
  pollIntervalMs?: number
}

export const waitForEmail = async ({
  to,
  subject,
  since,
  timeoutMs = 60_000,
  pollIntervalMs = 1_000,
}: WaitForEmailOptions): Promise<Email> => {
  const deadline = Date.now() + timeoutMs
  let lastSeen: Email[] = []
  // mail.tm stamps messages to the second, and a real inbox's clock may lag this one: a mail sent within the
  // trigger's own second would read as older.
  const after = since && remoteInbox ? new Date(Math.floor(since.getTime() / 1000) * 1000 - 1) : since

  while (Date.now() < deadline) {
    lastSeen = await inboxFor(to)
    const match = lastSeen.find(
      // `>=` would re-accept a mail delivered in the same millisecond as the
      // trigger, which is the stale one we are trying to skip.
      (email) => subjectMatches(email.subject, subject) && (!after || email.createdAt > after)
    )
    if (match) return match
    // mail.tm rate-limits per IP, so it is never polled faster than once a second.
    await new Promise((resolve) => setTimeout(resolve, useMailtm ? Math.max(pollIntervalMs, 1_000) : pollIntervalMs))
  }

  throw new Error(
    `Timed out after ${timeoutMs}ms waiting for an email to ${to} with subject containing ${JSON.stringify(subject)}.` +
      ` Inbox holds: ${JSON.stringify(lastSeen.map((email) => ({ subject: email.subject, at: email.createdAt })))}`
  )
}

/**
 * The numeric/alphanumeric code out of a verification or 2FA mail.
 *
 * Account mails say `…code is: <code>`; the 2FA mail has the code alone on a
 * line. Safe only because the caller already picked the right mail by subject.
 */
export const extractCode = (email: Email): string => {
  const match = email.body.match(/code is:\s*([A-Za-z0-9]+)/) ?? email.body.match(/^\s*([A-Za-z0-9]{4,8})\s*$/m)
  if (!match) {
    throw new Error(`No verification code in "${email.subject}". Body was:\n${email.body}`)
  }
  return match[1]
}

/** The action link out of a mail that carries one (verify, password reset, invite). */
export const extractLink = (email: Email): string => {
  const match = email.body.match(/https?:\/\/\S+/)
  if (!match) {
    throw new Error(`No link in "${email.subject}". Body was:\n${email.body}`)
  }
  return match[0]
}

/** Waits for a mail and returns its code in one step. */
export const waitForCode = async (options: WaitForEmailOptions): Promise<string> =>
  extractCode(await waitForEmail(options))
