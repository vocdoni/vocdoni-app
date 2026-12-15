import type { VotingProcessResponse } from '@vocdoni/api-types'
import { MaxProcessDurationDays } from '~constants'
import { isTerminalQuestion, type VoteState } from './vote-state'

/** The new end must come at least this long after the stored one. */
export const MIN_LEAD_MS = 5 * 60_000
/** The backend re-closes each open question on chain, about a minute per question, before it accepts a change. */
export const PER_QUESTION_MS = 60_000

const DAY_MS = 24 * 60 * 60_000

export type EndDateProblem = 'tooSoon' | 'tooLong' | 'closing' | 'invalid'

const parseDate = (value: string | undefined) => {
  const date = value ? new Date(value) : undefined
  return date && !isNaN(date.getTime()) ? date : undefined
}

/** Questions still open on chain: the ones an extension re-closes, so the ones that can be extended. */
export const openQuestionCount = (process: VotingProcessResponse): number =>
  process.questions.filter((question) => !isTerminalQuestion(question) && !!question.upstreamId).length

/**
 * The earliest and latest end an extension may set, or undefined when it cannot be extended at all (a draft, missing
 * dates, or no question left open). The minimum is cut to whole seconds, as the backend compares it, then rounded up to a
 * whole minute, the step the form shows and takes.
 */
export const extensionBounds = (process: VotingProcessResponse): { min: Date; max: Date } | undefined => {
  const end = parseDate(process.endDate)
  const start = parseDate(process.startDate)
  if (!process.published || !end || !start || !openQuestionCount(process)) return undefined
  const storedEnd = Math.floor(end.getTime() / 1000) * 1000
  return {
    min: new Date(Math.ceil((storedEnd + MIN_LEAD_MS) / 60_000) * 60_000),
    max: new Date(start.getTime() + MaxProcessDurationDays * DAY_MS),
  }
}

/** From this moment on the backend refuses an extension: the vote is too close to its end to change it safely. */
export const extensionClosesAt = (process: VotingProcessResponse): Date | undefined => {
  const end = parseDate(process.endDate)
  return end ? new Date(end.getTime() - MIN_LEAD_MS - PER_QUESTION_MS * openQuestionCount(process)) : undefined
}

/**
 * Whether the organiser may extend the end now: only while the vote runs, and before the closing window. A question-by-
 * question vote that has started but has no question open yet reads as `ready`, and counts as running too.
 */
export const canExtendEndDate = (process: VotingProcessResponse, state: VoteState, now: Date): boolean => {
  const start = parseDate(process.startDate)
  const running = state === 'live' || state === 'paused' || (state === 'ready' && !!start && now >= start)
  if (!running) return false
  const bounds = extensionBounds(process)
  const closesAt = extensionClosesAt(process)
  return !!bounds && !!closesAt && now < closesAt && bounds.min <= bounds.max
}

/** Why a chosen end cannot be sent, or undefined when it can. The closing window wins over the date itself. */
export const endDateProblem = (process: VotingProcessResponse, date: Date, now: Date): EndDateProblem | undefined => {
  const bounds = extensionBounds(process)
  const closesAt = extensionClosesAt(process)
  if (!bounds || !closesAt) return undefined
  if (now >= closesAt) return 'closing'
  // Compares false with both bounds, so an unparsable date would pass for a valid one.
  if (isNaN(date.getTime())) return 'invalid'
  if (date < bounds.min) return 'tooSoon'
  if (date > bounds.max) return 'tooLong'
  return undefined
}

/** The end as the backend takes it: RFC 3339 in UTC, whole seconds. */
export const toRfc3339Seconds = (date: Date): string => date.toISOString().replace(/\.\d{3}Z$/, 'Z')
