import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { expect, test } from '../helpers/fixtures'
import { type Email, type WaitForEmailOptions, waitForCode, waitForEmail } from '../helpers/mailhog'

/**
 * What one smoke case leaves for the next ones. Kept on disk, not in memory: Playwright restarts the worker after a
 * failed test, and the cases after it still run from what the earlier ones left.
 */

const runId = process.env.QA_SMOKE_RUN_ID
if (!runId) throw new Error('QA_SMOKE_RUN_ID is not set: run the smoke project with E2E_REMOTE=1')

/** Prefix of every organization and member name the run creates, so its data on the environment is recognisable. */
export const runPrefix = `qa-smoke-${runId}`

export type SmokeMember = { memberNumber: string; name: string; surname: string; email: string; phone: string }

export type SmokeState = {
  admin?: { email: string; password: string; firstName: string }
  organization?: string
  /** The signed-in admin's session restored by `adminSession`, saved once A1 verifies the email; cases that need the
   * organization also require `organization`, which A2 sets. */
  session?: string
  members?: SmokeMember[]
  census?: { name: string; size: number }
  processId?: string
  /** The receipt code of V2's vote. */
  voteId?: string
}

const stateFile = join(tmpdir(), `${runPrefix}.json`)
const sessionFile = join(tmpdir(), `${runPrefix}-session.json`)

export const readState = (): SmokeState => (existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')) : {})

export const saveState = (patch: Partial<SmokeState>): void => {
  writeFileSync(stateFile, JSON.stringify({ ...readState(), ...patch }, null, 2))
}

/** Skips the case, naming what is missing, when an earlier case did not leave it. */
export const requireState = <K extends keyof SmokeState>(...keys: K[]): Required<Pick<SmokeState, K>> => {
  const state = readState()
  const missing = keys.filter((key) => state[key] === undefined)
  test.skip(missing.length > 0, `an earlier case did not leave: ${missing.join(', ')}`)
  return state as Required<Pick<SmokeState, K>>
}

/**
 * A password for the run's accounts, derived from the run's secret: never a constant checked into the repo. qa-smoke.yml
 * derives the admin's the same way, to mask it in the log.
 */
export const runPassword = (label: string): string =>
  `Qa1-${createHash('sha256')
    .update(`${process.env.E2E_MAILTM_SECRET ?? runPrefix}:${label}`)
    .digest('hex')
    .slice(0, 20)}`

/** Saves the signed-in admin's browser storage, for the cases that start signed in. */
export const saveSession = async (page: Page): Promise<void> => {
  await page.context().storageState({ path: sessionFile })
  saveState({ session: sessionFile })
}

/**
 * The `storageState` option of a file whose cases start signed in as the admin: `test.use({ storageState:
 * adminSession })`. Without a saved session the case starts signed out and `requireState('session')` skips it.
 */
export const adminSession = async (
  // eslint-disable-next-line no-empty-pattern
  {}: object,
  use: (path: string | undefined) => Promise<void>
): Promise<void> => {
  const { session } = readState()
  await use(session && existsSync(session) ? session : undefined)
}

/** A toast (or any status text) with exactly this text. */
export const expectText = async (page: Page, text: string | RegExp, timeout = 30_000): Promise<void> => {
  await expect(page.getByText(text).first()).toBeVisible({ timeout })
}

/**
 * Differs from `code` in its last character and keeps its alphabet, so the form still takes and submits it. Changing
 * the last one keeps the boxes from holding a full valid code before the fill ends, when an equal code was sent again.
 */
export const wrongCode = (code: string): string => {
  const last = code.slice(-1)
  const next = /[0-9]/.test(last) ? String((Number(last) + 1) % 10) : last === 'a' ? 'b' : 'a'
  return `${code.slice(0, -1)}${next}`
}

// A real inbox either has the mail within seconds or lost it, so a longer wait only delays the outcome.
const MAIL_WAIT_MS = 30_000

// mail.tm drops mail now and then; on our own inbox a lost mail points at the sending side.
const LOST_MAIL_HINT =
  process.env.E2E_INBOX === 'mailtm' ? 'possibly mail.tm flakiness' : "check the mail provider's logs for it"

/** A note on the case that the run issue prints next to it. */
const noteMail = (description: string) => test.info().annotations.push({ type: 'mail', description })

/**
 * The code of a mail the case asked for. If it is not there in time, sends it again once, as a person would, and notes
 * it on the case: the run issue shows the lost mail instead of a red case or a silent pass.
 */
export const codeWithResend = async (options: WaitForEmailOptions, resend: () => Promise<void>): Promise<string> => {
  try {
    return await waitForCode({ ...options, timeoutMs: MAIL_WAIT_MS })
  } catch {
    noteMail(`the first mail did not arrive within 30 s, so it was sent again (${LOST_MAIL_HINT})`)
    const since = new Date()
    await resend()
    return waitForCode({ ...options, since, timeoutMs: MAIL_WAIT_MS })
  }
}

/** A mail nothing can ask for again: when it does not arrive in time, the case notes it and goes on without it. */
export const mailOrNote = async (options: WaitForEmailOptions, what: string): Promise<Email | undefined> => {
  try {
    return await waitForEmail({ ...options, timeoutMs: MAIL_WAIT_MS })
  } catch {
    noteMail(`${what} did not arrive within 30 s (${LOST_MAIL_HINT})`)
    return undefined
  }
}
