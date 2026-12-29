import type { QuestionStatus, VotingProcessQuestion, VotingProcessResponse } from '@vocdoni/api-types'
import {
  activeQuestionIds,
  canceledAt,
  canOpenQuestion,
  compareVoteRows,
  countByFilter,
  deriveQuestionState,
  deriveVoteState,
  draftWarning,
  isLastQuestionLeft,
  isSettledQuestion,
  matchesSearch,
  nonTerminalQuestionIds,
  normalizeSearch,
  openQuestionBlock,
  pausedHoldIds,
  percentOf,
  questionElectorate,
  timeLeft,
  toVoteRows,
  waitingQuestionIds,
} from './vote-state'

const NOW = new Date('2026-06-15T12:00:00Z')

const question = (
  status: QuestionStatus,
  index = 0,
  extra: Partial<VotingProcessQuestion> = {}
): VotingProcessQuestion =>
  ({
    id: `q${index}`,
    parentProcessId: 'p1',
    title: { default: `Question ${index + 1}` },
    choices: [],
    ballotProtocol: {} as VotingProcessQuestion['ballotProtocol'],
    type: 'singlechoice',
    secretUntilTheEnd: false,
    status,
    ...extra,
  }) as VotingProcessQuestion

const vote = (statuses: QuestionStatus[], extra: Record<string, unknown> = {}): VotingProcessResponse =>
  ({
    id: 'p1',
    orgAddress: 'org',
    title: { default: 'Annual assembly' },
    census: { size: 312 },
    published: true,
    startDate: '2026-06-01T08:00:00Z',
    endDate: '2026-07-01T20:00:00Z',
    questions: statuses.map((status, index) => question(status, index)),
    ...extra,
  }) as VotingProcessResponse

const byQuestion = { initialStatus: 'PAUSED' }

describe('pausedHoldIds', () => {
  const process = () => {
    const p = vote(['PAUSED', 'PAUSED', 'PAUSED', 'ONGOING'], byQuestion)
    p.questions[0].results = { voteCount: 5 }
    return p
  }

  it('takes the remembered paused questions over the voted ones', () => {
    expect(pausedHoldIds(process(), new Set(['q1', 'q3']))).toEqual(['q1'])
  })

  it('falls back to every paused question with votes without a memory', () => {
    expect(pausedHoldIds(process())).toEqual(['q0'])
    expect(pausedHoldIds(vote(['PAUSED']), new Set(['q0']))).toEqual([])
  })
})

describe('several questions open at once', () => {
  const qbq = (statuses: QuestionStatus[], voted: number[] = []) => {
    const p = vote(statuses, byQuestion)
    voted.forEach((index) => (p.questions[index].results = { voteCount: 5 }))
    return p
  }
  const block = (p: VotingProcessResponse, index: number, now = NOW, remembered?: ReadonlySet<string>) =>
    openQuestionBlock(p, p.questions[index], now, remembered)

  it('lets a waiting question open beside the open ones, and an open one is not waiting', () => {
    const p = qbq(['RESULTS', 'ONGOING', 'PAUSED', 'PAUSED'], [0, 1])
    expect(activeQuestionIds(p, NOW)).toEqual(['q1'])
    expect(block(p, 2)).toBeNull()
    expect(block(p, 3)).toBeNull()
    expect(block(p, 1)).toBe('notWaiting')
    expect(canOpenQuestion(p, p.questions[2], NOW)).toBe(true)
  })

  it('reads any number of open questions as one live vote', () => {
    const p = qbq(['ONGOING', 'ONGOING', 'PAUSED'], [0, 1])
    expect(deriveVoteState(p, NOW)).toBe('live')
    expect(activeQuestionIds(p, NOW)).toEqual(['q0', 'q1'])
    expect(deriveQuestionState(p.questions[0], p, NOW)).toBe('open')
    expect(deriveQuestionState(p.questions[1], p, NOW)).toBe('open')
  })

  it('counts a paused question as active: it resumes beside an open one, and alone it pauses the vote', () => {
    const both = qbq(['ONGOING', 'PAUSED', 'PAUSED'], [0, 1])
    expect(activeQuestionIds(both, NOW)).toEqual(['q0', 'q1'])
    expect(block(both, 1)).toBeNull()
    expect(block(both, 2)).toBeNull()
    // Nothing open and a voted question paused: the vote reads paused, and only "Resume the vote" moves it.
    const alone = qbq(['RESULTS', 'PAUSED', 'PAUSED'], [0, 1])
    expect(activeQuestionIds(alone, NOW)).toEqual(['q1'])
    expect(block(alone, 1)).toBe('votePaused')
    expect(block(alone, 2)).toBe('votePaused')
  })

  it('lets any question to open open when none is active', () => {
    const p = qbq(['RESULTS', 'PAUSED', 'PAUSED'], [0])
    expect(activeQuestionIds(p, NOW)).toEqual([])
    expect(block(p, 1)).toBeNull()
    expect(canOpenQuestion(p, p.questions[2], NOW)).toBe(true)
  })

  it('holds every question while the whole vote is paused, even one this browser remembers with no votes', () => {
    const p = qbq(['PAUSED', 'PAUSED'])
    expect(block(p, 1)).toBeNull()
    expect(block(p, 1, NOW, new Set(['q0']))).toBe('votePaused')
  })

  it('lists every question that can open now, paused ones included, and none while the vote cannot take them', () => {
    expect(waitingQuestionIds(qbq(['RESULTS', 'ONGOING', 'PAUSED', 'PAUSED'], [0, 1]), NOW)).toEqual(['q2', 'q3'])
    // A paused question with votes beside an open one is not held: it opens with the others.
    expect(waitingQuestionIds(qbq(['ONGOING', 'PAUSED'], [1]), NOW)).toEqual(['q1'])
    expect(waitingQuestionIds(qbq(['PAUSED', 'PAUSED']), NOW)).toEqual(['q0', 'q1'])
    expect(waitingQuestionIds(qbq(['PAUSED', 'PAUSED']), NOW, new Set(['q0']))).toEqual([])
    expect(waitingQuestionIds(qbq(['PAUSED', 'PAUSED']), new Date('2026-05-01T12:00:00Z'))).toEqual([])
    expect(waitingQuestionIds(qbq(['RESULTS', 'ENDED'], [0, 1]), NOW)).toEqual([])
    expect(waitingQuestionIds(vote(['PAUSED']), NOW)).toEqual([])
  })

  it('opens nothing when every question is closed, before the start, nor in an all-at-once vote', () => {
    const closed = qbq(['RESULTS', 'ENDED'], [0, 1])
    expect(block(closed, 1)).toBe('over')
    const early = qbq(['PAUSED', 'PAUSED'])
    expect(block(early, 0, new Date('2026-05-01T12:00:00Z'))).toBe('beforeStart')
    const together = vote(['PAUSED'])
    expect(block(together, 0)).toBe('notByQuestion')
  })
})

describe('isLastQuestionLeft (R30)', () => {
  it('is true only when every other question is over', () => {
    const p = vote(['RESULTS', 'CANCELED', 'ONGOING'], byQuestion)
    expect(isLastQuestionLeft(p, 'q2')).toBe(true)
    const more = vote(['RESULTS', 'ONGOING', 'PAUSED'], byQuestion)
    expect(isLastQuestionLeft(more, 'q1')).toBe(false)
    expect(isLastQuestionLeft(more, 'missing')).toBe(false)
  })
})

describe('isSettledQuestion', () => {
  it('is settled on a final tally or a terminal status, never on the clock alone', () => {
    expect(isSettledQuestion(question('ENDED'))).toBe(true)
    expect(isSettledQuestion(question('RESULTS'))).toBe(true)
    expect(isSettledQuestion(question('ONGOING', 0, { results: { finalResults: true } }))).toBe(true)
    expect(isSettledQuestion(question('ONGOING'), { finalResults: true })).toBe(true)
    expect(isSettledQuestion(question('ONGOING'), { finalResults: false })).toBe(false)
    expect(isSettledQuestion(question('PAUSED'))).toBe(false)
  })

  it('is settled when canceled, so a vote ended beside a canceled question shows its results as final', () => {
    expect(isSettledQuestion(question('CANCELED'))).toBe(true)
    const ended = vote(['ENDED', 'CANCELED'], byQuestion)
    expect(deriveVoteState(ended, NOW, new Set())).toBe('closed')
    expect(ended.questions.every((q) => isSettledQuestion(q, { finalResults: true }))).toBe(true)
  })
})

describe('participation', () => {
  it('rounds to an integer percent and has none without a census size', () => {
    expect(percentOf(184, 312)).toBe(59)
    expect(percentOf(5, 0)).toBeUndefined()
    expect(percentOf(5, undefined)).toBeUndefined()
  })

  it('never rounds a partial share to 0% or 100%', () => {
    expect(percentOf(311, 312)).toBe(99)
    expect(percentOf(1, 400)).toBe(1)
    expect(percentOf(0, 400)).toBe(0)
    expect(percentOf(400, 400)).toBe(100)
  })

  it('divides a restricted question by its own electorate', () => {
    const process = vote(['ONGOING'])
    expect(questionElectorate(question('ONGOING', 0, { eligibleMemberIds: ['a', 'b'] }), process, true)).toBe(2)
    expect(questionElectorate(question('ONGOING'), process, true)).toBe(312)
  })

  it('knows no electorate for someone who cannot manage the vote (the API strips the restriction for them)', () => {
    expect(questionElectorate(question('ONGOING'), vote(['ONGOING']), false)).toBeUndefined()
  })
})

describe('nonTerminalQuestionIds', () => {
  it('never targets an ended, tallied or canceled question', () => {
    expect(nonTerminalQuestionIds(vote(['RESULTS', 'ONGOING', 'PAUSED', 'CANCELED', 'ENDED']))).toEqual(['q1', 'q2'])
    expect(nonTerminalQuestionIds(null)).toEqual([])
  })
})

describe('canceledAt', () => {
  it('is the end the backend recorded, also for a vote canceled before its start', () => {
    const p = vote(['CANCELED'], {
      startDate: '2026-06-20T00:00:00Z',
      endDate: '2026-07-01T00:00:00Z',
      endedAt: '2026-06-11T09:30:00Z',
    })
    expect(canceledAt(p)).toEqual(new Date('2026-06-11T09:30:00Z'))
  })

  it("falls back to the questions' end, and never to the schedule", () => {
    const fromQuestions = vote([], {
      startDate: '2026-06-20T00:00:00Z',
      questions: [question('CANCELED', 0, { endedAt: '2026-06-11T09:30:00Z' })],
    })
    expect(canceledAt(fromQuestions)).toEqual(new Date('2026-06-11T09:30:00Z'))
    expect(canceledAt(vote(['CANCELED'], { startDate: '2026-06-20T00:00:00Z' }))).toBeUndefined()
  })
})

describe('list rows', () => {
  const fixtures: VotingProcessResponse[] = [
    vote(['UPCOMING'], { id: 'draft', published: false }),
    vote(['ONGOING'], { id: 'scheduled', startDate: '2026-06-20T00:00:00Z' }),
    vote(['ONGOING'], { id: 'live' }),
    vote(['PAUSED'], { id: 'paused' }),
    vote(['PAUSED', 'PAUSED'], { id: 'qbq-ready', ...byQuestion }),
    vote(['ENDED', 'PAUSED'], { id: 'qbq-mid', ...byQuestion }),
    vote(['ENDED'], { id: 'ended', endDate: '2026-06-10T00:00:00Z' }),
    vote(['RESULTS'], { id: 'results', endDate: '2026-06-12T00:00:00Z' }),
    vote(['CANCELED'], { id: 'canceled', endDate: '2026-06-11T00:00:00Z', endedAt: '2026-06-11T00:00:00Z' }),
  ]

  it('counts each chip so the five add up to all', () => {
    expect(countByFilter(toVoteRows(fixtures, NOW))).toEqual({
      all: 9,
      live: 2,
      paused: 1,
      ready: 2,
      drafts: 1,
      closed: 3,
    })
  })

  it('sorts live first, then paused, ready by start, drafts, and closed by end, latest first', () => {
    const order = toVoteRows(fixtures, NOW).map(({ process }) => process.id)
    expect(order.slice(0, 3).sort()).toEqual(['live', 'paused', 'qbq-mid'].sort())
    expect(order.indexOf('qbq-ready')).toBeLessThan(order.indexOf('scheduled'))
    expect(order.slice(-3)).toEqual(['results', 'canceled', 'ended'])
    expect(
      compareVoteRows({ process: fixtures[2], state: 'live' }, { process: fixtures[3], state: 'paused' })
    ).toBeLessThan(0)
  })

  it('sorts a vote canceled before its start by when it was canceled, never by its schedule', () => {
    // Canceled on 11 June, scheduled 20 June to 1 July: it belongs between the 12 June and the 10 June closes.
    const early = vote(['CANCELED'], {
      id: 'canceled-early',
      startDate: '2026-06-20T00:00:00Z',
      endDate: '2026-07-01T00:00:00Z',
      endedAt: '2026-06-11T00:00:00Z',
    })
    const rows = toVoteRows([fixtures[6], fixtures[7], early], NOW).map(({ process }) => process.id)
    expect(rows).toEqual(['results', 'canceled-early', 'ended'])
  })

  it('puts the live vote that ends soonest first', () => {
    const later = vote(['ONGOING'], { id: 'later', endDate: '2026-08-01T00:00:00Z' })
    const sooner = vote(['ONGOING'], { id: 'sooner', endDate: '2026-06-20T00:00:00Z' })
    expect(toVoteRows([later, sooner], NOW).map(({ process }) => process.id)).toEqual(['sooner', 'later'])
  })

  it('searches every language of the title, ignoring case and accents', () => {
    const process = vote([], { title: { default: 'Assemblea General', es: 'Asamblea Económica' } })
    expect(matchesSearch(process, normalizeSearch('ECONOMICA'))).toBe(true)
    expect(matchesSearch(process, normalizeSearch('assemblea'))).toBe(true)
    expect(matchesSearch(process, normalizeSearch('budget'))).toBe(false)
    expect(matchesSearch(process, '')).toBe(true)
  })

  it('warns about a draft with no end date or one already past', () => {
    expect(draftWarning(vote([], { published: false, endDate: undefined }), NOW)).toBe('missingEndDate')
    expect(draftWarning(vote([], { published: false, endDate: '2026-06-01T00:00:00Z' }), NOW)).toBe('endDatePassed')
    expect(draftWarning(vote([], { published: false }), NOW)).toBeNull()
  })
})

describe('timeLeft', () => {
  it('keeps the two largest units and nothing once the end has passed', () => {
    expect(timeLeft(new Date('2026-06-17T16:30:00Z'), NOW)).toEqual({ days: 2, hours: 4 })
    expect(timeLeft(new Date('2026-06-15T12:00:20Z'), NOW)).toEqual({ minutes: 1 })
    expect(timeLeft(new Date('2026-06-15T11:00:00Z'), NOW)).toBeNull()
    expect(timeLeft(undefined, NOW)).toBeNull()
  })
})
