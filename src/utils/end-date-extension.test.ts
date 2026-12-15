import type { VotingProcessQuestion, VotingProcessResponse } from '@vocdoni/api-types'
import {
  canExtendEndDate,
  endDateProblem,
  extensionBounds,
  extensionClosesAt,
  openQuestionCount,
  toRfc3339Seconds,
} from './end-date-extension'

const question = (status: VotingProcessQuestion['status'], upstreamId = 'chain-id') =>
  ({ id: `q-${status}-${upstreamId}`, status, upstreamId }) as VotingProcessQuestion

const process = (overrides: Partial<VotingProcessResponse> = {}) =>
  ({
    id: 'p1',
    published: true,
    startDate: '2026-01-01T10:00:00Z',
    endDate: '2026-03-01T10:00:00Z',
    questions: [question('ONGOING')],
    ...overrides,
  }) as unknown as VotingProcessResponse

// Start 1 Jan and a 90-day limit make the latest end 1 Apr; the stored end is 1 Mar.
const MIN = new Date('2026-03-01T10:05:00Z')
const MAX = new Date('2026-04-01T10:00:00Z')
const NOW = new Date('2026-02-01T10:00:00Z')
const CLOSES_AT = new Date('2026-03-01T09:54:00Z')
const START = new Date('2026-01-01T10:00:00Z')

describe('extensionBounds', () => {
  it('starts five minutes after the stored end and stops at ninety days from the start', () => {
    expect(extensionBounds(process())).toEqual({ min: MIN, max: MAX })
  })

  it('measures the minimum from the stored end cut to whole seconds', () => {
    const bounds = extensionBounds(process({ endDate: '2026-03-01T10:00:00.900Z' } as never))

    expect(bounds?.min).toEqual(MIN)
  })

  it('rounds the minimum up to a whole minute, so the minute the form shows can be typed', () => {
    const bounds = extensionBounds(process({ endDate: '2026-03-01T10:00:30Z' } as never))

    expect(bounds?.min).toEqual(new Date('2026-03-01T10:06:00Z'))
  })

  it('has no bounds for a draft, a missing date, or a vote with no question left open', () => {
    expect(extensionBounds(process({ published: false } as never))).toBeUndefined()
    expect(extensionBounds(process({ endDate: undefined } as never))).toBeUndefined()
    expect(extensionBounds(process({ startDate: undefined } as never))).toBeUndefined()
    expect(extensionBounds(process({ questions: [question('ENDED')] }))).toBeUndefined()
  })
})

describe('openQuestionCount', () => {
  it('counts the questions still open on chain, paused ones included', () => {
    const questions = [
      question('ONGOING'),
      question('PAUSED'),
      question('ENDED'),
      question('RESULTS'),
      question('CANCELED'),
      { id: 'not-on-chain', status: 'ONGOING' } as VotingProcessQuestion,
    ]

    expect(openQuestionCount(process({ questions }))).toBe(2)
  })
})

describe('extensionClosesAt', () => {
  it('is five minutes plus a minute per open question before the stored end', () => {
    expect(extensionClosesAt(process())).toEqual(CLOSES_AT)

    const three = [question('ONGOING', 'a'), question('PAUSED', 'b'), question('PAUSED', 'c')]
    expect(extensionClosesAt(process({ questions: three }))).toEqual(new Date('2026-03-01T09:52:00Z'))
  })
})

describe('canExtendEndDate', () => {
  it.each(['live', 'paused'] as const)('allows a %s vote before the closing window', (state) => {
    expect(canExtendEndDate(process(), state, NOW)).toBe(true)
  })

  it.each(['closed', 'canceled', 'draft'] as const)('refuses a %s vote', (state) => {
    expect(canExtendEndDate(process(), state, NOW)).toBe(false)
  })

  it('allows a ready vote from its start on, a question-by-question one before any question opens', () => {
    expect(canExtendEndDate(process(), 'ready', START)).toBe(true)
    expect(canExtendEndDate(process(), 'ready', NOW)).toBe(true)
  })

  it('refuses a ready vote that has not started yet', () => {
    expect(canExtendEndDate(process(), 'ready', new Date(START.getTime() - 1))).toBe(false)
  })

  it('refuses from the closing window on, and allows one millisecond before it', () => {
    expect(canExtendEndDate(process(), 'live', new Date(CLOSES_AT.getTime() - 1))).toBe(true)
    expect(canExtendEndDate(process(), 'live', CLOSES_AT)).toBe(false)
  })

  it('refuses a vote with no open question', () => {
    expect(canExtendEndDate(process({ questions: [question('ENDED')] }), 'live', NOW)).toBe(false)
  })
})

describe('endDateProblem', () => {
  it('accepts the bounds themselves', () => {
    expect(endDateProblem(process(), MIN, NOW)).toBeUndefined()
    expect(endDateProblem(process(), MAX, NOW)).toBeUndefined()
  })

  it('says a second before the minimum is too soon, and a minute after the maximum too long', () => {
    expect(endDateProblem(process(), new Date(MIN.getTime() - 1000), NOW)).toBe('tooSoon')
    expect(endDateProblem(process(), new Date(MAX.getTime() + 60_000), NOW)).toBe('tooLong')
  })

  it('reports the closing window before anything about the date', () => {
    expect(endDateProblem(process(), MIN, CLOSES_AT)).toBe('closing')
    expect(endDateProblem(process(), new Date(MIN.getTime() - 1000), CLOSES_AT)).toBe('closing')
  })

  it('refuses an unparsable date as invalid, since it passes both bounds checks', () => {
    expect(endDateProblem(process(), new Date('not a date'), NOW)).toBe('invalid')
  })

  it('has no problem to report for a vote that cannot be extended', () => {
    expect(endDateProblem(process({ published: false } as never), MIN, NOW)).toBeUndefined()
  })
})

describe('toRfc3339Seconds', () => {
  it('writes UTC without milliseconds', () => {
    expect(toRfc3339Seconds(new Date('2026-12-31T23:59:59.500Z'))).toBe('2026-12-31T23:59:59Z')
  })
})
