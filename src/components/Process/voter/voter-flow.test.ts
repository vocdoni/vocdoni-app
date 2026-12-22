import type { VotingProcessQuestion } from '@vocdoni/api-types'
import {
  BallotType,
  encodeQuestionSelections,
  questionSelectionRange,
  tryInferQuestionBallotType,
} from '@vocdoni/ballot'
import {
  approvalCap,
  batchSize,
  castOutcomeOf,
  chainRecordOf,
  deriveVoterScreen,
  droppedShownOn,
  formValuesFor,
  heldByDrop,
  historyStateFor,
  initialVoterState,
  isAnswered,
  isEmptyAnswer,
  isRoomCast,
  isRoomVisible,
  landingStep,
  lateCastOf,
  mayReopen,
  nothingLeftToCast,
  questionBefore,
  readsClosed,
  roomCastOf,
  roomGroup,
  sameStep,
  sendingPhase,
  stepAfter,
  stepAfterCast,
  splitGroupCast,
  stepFromHistory,
  SUMMARY,
  voterReducer,
  walkOf,
  walkQuestionState,
  walkStep,
  type RoomCast,
  type RoomFacts,
  type VoterFacts,
  type VoterLocalState,
  type VoterScreen,
} from './voter-flow'
import { VOTER_CLOCK_TOLERANCE_MS } from './live'
import type { QuestionState, VoteState } from '~utils/vote-state'

// A question-by-question vote's room: each entry is a state, or [state, cast, endedAt].
const roomOf = (
  entries: Array<QuestionState | [QuestionState, RoomCast?, (number | null)?]>,
  voteState: VoteState = 'live',
  showsResult = false
): RoomFacts => ({
  voteState,
  questions: entries.map((entry, index) => {
    const [state, cast = 'none', endedAt = null] = Array.isArray(entry) ? entry : [entry]
    return { id: `q${index + 1}`, state, cast, endedAt, ...(showsResult ? { showsResult } : {}) }
  }),
})
const OPEN3 = roomOf(['open', 'open', 'open'])

// A connected member of an ongoing three-question vote, every question open, who has answered nothing yet.
const facts = (over: Partial<VoterFacts> = {}): VoterFacts => ({
  loaded: true,
  status: 'ONGOING',
  room: OPEN3,
  endedBySchedule: false,
  secretUntilTheEnd: false,
  resultsShown: true,
  connected: true,
  challengePending: false,
  membership: 'ok',
  checkFailed: false,
  voterStateReady: true,
  hasVoted: false,
  isAbleToVote: true,
  voting: false,
  answered: [false, false, false],
  ...over,
})
const local = (over: Partial<VoterLocalState> = {}): VoterLocalState => ({ ...initialVoterState, ...over })
const screen = (f: Partial<VoterFacts> = {}, l: Partial<VoterLocalState> = {}) => deriveVoterScreen(facts(f), local(l))
const qbq = (room: RoomFacts, over: Partial<VoterFacts> = {}): Partial<VoterFacts> => ({
  room,
  byQuestion: true,
  answered: room.questions.map(() => false),
  ...over,
})
const question = (index: number, votable = true): VoterScreen => ({ kind: 'question', index, votable })
const at = (index: number) => ({ name: 'question' as const, index })
// Questions 1 and 2 closed and voted, 3 open, 4 to open.
const LIVE = roomOf([['closed', 'recorded', 1], ['closed', 'recorded', 2], 'open', 'toOpen'])

describe('deriveVoterScreen: precedence, first match wins', () => {
  it('waits for the process read', () => {
    expect(screen({ loaded: false })).toEqual({ kind: 'checking' })
  })

  it('sending: a cast in flight beats everything, even a vote that just closed or was canceled', () => {
    expect(screen({ voting: true, status: 'CANCELED' })).toEqual({ kind: 'sending' })
    expect(screen({ voting: true, endedBySchedule: true })).toEqual({ kind: 'sending' })
    expect(screen({ voting: true, connected: false })).toEqual({ kind: 'sending' })
  })

  it('canceled: wins over the summary, so the page turns live when the org cancels after the voter cast', () => {
    expect(screen({ status: 'CANCELED', connected: false })).toEqual({ kind: 'canceled' })
    expect(screen({ status: 'CANCELED' }, { castDone: true, step: SUMMARY })).toEqual({ kind: 'canceled' })
  })

  it('identify first, even before a question opens or while paused', () => {
    const ready = roomOf(['toOpen', 'toOpen'], 'ready')
    expect(screen(qbq(ready, { connected: false, status: 'PAUSED' }))).toEqual({ kind: 'identify' })
    expect(screen(qbq(LIVE, { connected: false }))).toEqual({ kind: 'identify' })
    expect(screen(qbq(LIVE, { connected: false, challengePending: true }))).toEqual({ kind: 'code' })
    expect(screen({ status: 'PAUSED', connected: false })).toEqual({ kind: 'identify' })
  })

  it('an ended vote is closed, with its results', () => {
    expect(screen(qbq(LIVE, { status: 'ENDED', connected: false }))).toEqual({ kind: 'closed' })
    expect(screen(qbq(LIVE, { endedBySchedule: true }), { viewResults: true })).toEqual({
      kind: 'results',
      state: 'final',
    })
  })

  it('upcoming always precedes identification', () => {
    expect(screen({ status: 'UPCOMING', connected: false })).toEqual({ kind: 'upcoming' })
    expect(screen({ status: 'UPCOMING' }, { checkReceipt: true })).toEqual({ kind: 'upcoming' })
  })

  it('closed: by stored status or by the clock, before identification', () => {
    expect(screen({ status: 'ENDED', connected: false })).toEqual({ kind: 'closed' })
    expect(screen({ status: 'RESULTS' })).toEqual({ kind: 'closed' })
    expect(screen({ endedBySchedule: true, connected: true })).toEqual({ kind: 'closed' })
  })

  it('unavailable: a missing status, or no question read', () => {
    expect(screen({ status: null, connected: false })).toEqual({ kind: 'unavailable' })
    expect(screen({ room: null })).toEqual({ kind: 'unavailable' })
    expect(screen({ room: roomOf([]), connected: false })).toEqual({ kind: 'unavailable' })
  })

  it('not connected: identify, or the code screen while a challenge waits', () => {
    expect(screen({ connected: false })).toEqual({ kind: 'identify' })
    expect(screen({ connected: false, challengePending: true })).toEqual({ kind: 'code' })
    expect(screen({ connected: false }, { notice: 'sessionExpired' })).toEqual({
      kind: 'identify',
      notice: 'sessionExpired',
    })
  })

  it('checking: connected while the membership check has not answered, or the SDK state is not in', () => {
    expect(screen({ membership: 'pending' })).toEqual({ kind: 'checking' })
    expect(screen({ membership: 'idle' })).toEqual({ kind: 'checking' })
    expect(screen({ voterStateReady: false })).toEqual({ kind: 'checking' })
  })

  it('the membership check refused for good: unavailable', () => {
    expect(screen({ membership: 'unavailable' })).toEqual({ kind: 'unavailable', refused: true })
  })

  it('session lost, or not a member', () => {
    expect(screen({ membership: 'sessionLost' })).toEqual({ kind: 'identify', notice: 'sessionExpired' })
    expect(screen({ membership: 'notInProcess' })).toEqual({ kind: 'notEligible' })
  })

  it('after "Check your vote" on an ended vote: already voted for a voter who cast, closed for one who did not', () => {
    const cast = roomOf([['closed', 'recorded', 1], 'closed'], 'closed')
    expect(screen({ status: 'ENDED', room: cast }, { checkReceipt: true })).toEqual({ kind: 'alreadyVoted' })
    expect(screen({ status: 'ENDED', room: roomOf(['closed'], 'closed') }, { checkReceipt: true })).toEqual({
      kind: 'closed',
    })
    expect(screen({ status: 'ENDED', connected: false }, { checkReceipt: true })).toEqual({ kind: 'identify' })
  })

  it('once the vote is over, a connected voter who cast keeps their codes (already voted)', () => {
    const all = roomOf(
      [
        ['closed', 'recorded', 1],
        ['closed', 'recorded', 2],
      ],
      'closed'
    )
    const some = roomOf([['closed', 'recorded', 1], 'closed'], 'closed')
    const anonymous = roomOf([['closed', 'authorised', 1], 'closed'], 'closed')
    for (const room of [all, some, anonymous]) {
      expect(screen({ status: 'ENDED', room })).toEqual({ kind: 'alreadyVoted' })
      expect(screen({ endedBySchedule: true, room })).toEqual({ kind: 'alreadyVoted' })
      expect(screen({ status: 'ENDED', room }, { viewResults: true })).toEqual({ kind: 'results', state: 'final' })
      expect(screen({ status: 'ENDED', room }, { checkReceipt: true })).toEqual({ kind: 'alreadyVoted' })
      expect(screen({ status: 'ENDED', room, connected: false })).toEqual({ kind: 'closed' })
    }
  })

  it('once the vote is over, a connected voter waits for the check and the SDK state before closed or their codes', () => {
    const some = roomOf([['closed', 'recorded', 1], 'closed'], 'closed')
    const none = roomOf(['closed', 'closed'], 'closed')
    expect(screen({ status: 'ENDED', room: some, membership: 'pending' })).toEqual({ kind: 'checking' })
    expect(screen({ status: 'ENDED', room: some, membership: 'idle' })).toEqual({ kind: 'checking' })
    expect(screen({ status: 'ENDED', room: some })).toEqual({ kind: 'alreadyVoted' })
    expect(screen({ status: 'ENDED', room: some, voterStateReady: false })).toEqual({ kind: 'checking' })
    expect(screen({ endedBySchedule: true, room: some, voterStateReady: false })).toEqual({ kind: 'checking' })
    expect(screen({ status: 'ENDED', room: none, voterStateReady: false })).toEqual({ kind: 'checking' })
    expect(screen({ status: 'ENDED', room: none })).toEqual({ kind: 'closed' })
    expect(screen({ status: 'ENDED', room: some, voterStateReady: false }, { viewResults: true })).toEqual({
      kind: 'results',
      state: 'final',
    })
  })

  it('once the vote is over, a cast only the SDK reports waits for its state, then shows the codes', () => {
    for (const cast of ['authorised', 'lost'] as const) {
      const room = roomOf([['closed', cast, 1], 'closed'], 'closed')
      expect(screen({ status: 'ENDED', room, voterStateReady: false })).toEqual({ kind: 'checking' })
      expect(screen({ endedBySchedule: true, room, voterStateReady: false })).toEqual({ kind: 'checking' })
      expect(screen({ status: 'ENDED', room, voterStateReady: true })).toEqual({ kind: 'alreadyVoted' })
    }
  })

  it('a check that failed with no answer shows closed after the end, and still checking before it', () => {
    const some = roomOf([['closed', 'recorded', 1], 'closed'], 'closed')
    const failed = { membership: 'pending', checkFailed: true } as const
    expect(screen({ status: 'ENDED', room: some, ...failed })).toEqual({ kind: 'closed' })
    expect(screen({ endedBySchedule: true, room: some, ...failed })).toEqual({ kind: 'closed' })
    expect(screen({ status: 'ENDED', room: some, membership: 'pending', checkFailed: false })).toEqual({
      kind: 'checking',
    })
    expect(screen({ status: 'ONGOING', ...failed })).toEqual({ kind: 'checking' })
  })

  it('once the vote is over, a check that failed or found no member shows closed, with no wait', () => {
    const some = roomOf([['closed', 'recorded', 1], 'closed'], 'closed')
    for (const membership of ['unavailable', 'sessionLost', 'notInProcess'] as const) {
      expect(screen({ status: 'ENDED', room: some, membership })).toEqual({ kind: 'closed' })
      expect(screen({ status: 'ENDED', room: some, membership, voterStateReady: false })).toEqual({ kind: 'closed' })
    }
  })

  it('once the vote is over, a connected voter with nothing cast, or a failed cast, gets closed once checked', () => {
    const none = roomOf(['closed', ['closed', 'unknown', 1]], 'closed')
    expect(screen({ status: 'ENDED', room: none })).toEqual({ kind: 'closed' })
    const some = roomOf([['closed', 'recorded', 1], 'closed'], 'closed')
    const failed = { castError: 'errors.vote_failed' }
    expect(screen({ status: 'ENDED', room: some, membership: 'pending' }, failed)).toEqual({ kind: 'checking' })
    expect(screen({ status: 'ENDED', room: some }, failed)).toEqual({ kind: 'closed' })
  })

  it('a member who may vote no question, and cast none, lands on notEligible', () => {
    const none = roomOf(['open', 'open'])
    none.questions = none.questions.map((entry) => ({ ...entry, eligible: false }))
    expect(screen({ room: none })).toEqual({ kind: 'notEligible' })
  })

  it('every question of the voter canceled: nothing to walk', () => {
    expect(screen({ room: roomOf(['canceled', 'canceled']) })).toEqual({ kind: 'notEligible' })
  })
})

describe('deriveVoterScreen: results links', () => {
  it('shows results in place of identify, closed and the walk', () => {
    expect(screen({ connected: false }, { viewResults: true })).toEqual({ kind: 'results', state: 'provisional' })
    expect(screen({ status: 'ENDED' }, { viewResults: true })).toEqual({ kind: 'results', state: 'final' })
    expect(screen({}, { viewResults: true, step: SUMMARY })).toEqual({ kind: 'results', state: 'provisional' })
    expect(screen({ secretUntilTheEnd: true }, { viewResults: true })).toEqual({ kind: 'results', state: 'hidden' })
  })

  it('never when the creator hid the results from voters', () => {
    const hidden = { resultsShown: false }
    expect(screen({ ...hidden, connected: false }, { viewResults: true }).kind).toBe('identify')
    expect(screen({ ...hidden, status: 'ENDED' }, { viewResults: true }).kind).toBe('closed')
    expect(screen(hidden, { viewResults: true, step: SUMMARY }).kind).toBe('summary')
  })

  it('never over sending, canceled, upcoming or a pending code', () => {
    expect(screen({ voting: true }, { viewResults: true }).kind).toBe('sending')
    expect(screen({ status: 'CANCELED' }, { viewResults: true }).kind).toBe('canceled')
    expect(screen({ status: 'UPCOMING' }, { viewResults: true }).kind).toBe('upcoming')
    expect(screen({ connected: false, challengePending: true }, { viewResults: true }).kind).toBe('code')
  })

  it('a vote whose questions open one by one keeps the results hidden while it runs', () => {
    expect(screen(qbq(LIVE, { connected: false }), { viewResults: true })).toEqual({
      kind: 'results',
      state: 'hidden',
    })
  })

  it('follows the vote: hidden or provisional turn final when it ends, by its status or by the clock', () => {
    const visitor = { connected: false }
    expect(screen({ ...visitor, secretUntilTheEnd: true, status: 'RESULTS' }, { viewResults: true })).toEqual({
      kind: 'results',
      state: 'final',
    })
    expect(screen({ ...visitor, endedBySchedule: true }, { viewResults: true })).toEqual({
      kind: 'results',
      state: 'final',
    })
  })
})

describe('the walk', () => {
  it('walkOf: every question the voter may vote that is not canceled, in agenda order', () => {
    const room = roomOf([['closed', 'recorded', 1], 'canceled', 'open', 'toOpen', 'paused'])
    room.questions[4] = { ...room.questions[4], eligible: false }
    expect(walkOf(room.questions)).toEqual([0, 2, 3])
  })

  it('landingStep: the first votable question, else the summary', () => {
    expect(landingStep(LIVE.questions)).toEqual(at(2))
    expect(landingStep(roomOf(['toOpen', 'open', 'open']).questions)).toEqual(at(1))
    expect(landingStep(roomOf([['open', 'recorded'], 'toOpen']).questions)).toEqual(SUMMARY)
    expect(landingStep(roomOf(['paused', 'paused']).questions)).toEqual(SUMMARY)
  })

  it('walkStep keeps a step on the walk, and lands again from one that is not', () => {
    expect(walkStep(LIVE.questions, at(0))).toEqual(at(0))
    expect(walkStep(LIVE.questions, SUMMARY)).toEqual(SUMMARY)
    expect(walkStep(LIVE.questions, null)).toEqual(at(2))
    expect(walkStep(LIVE.questions, at(9))).toEqual(at(2))
    expect(walkStep(roomOf(['open', 'canceled']).questions, at(1))).toEqual(at(0))
  })

  it('stepAfter and questionBefore follow the walk, skipping what is not on it', () => {
    const room = roomOf(['open', 'canceled', 'toOpen'])
    expect(stepAfter(room.questions, 0)).toEqual(at(2))
    expect(stepAfter(room.questions, 2)).toEqual(SUMMARY)
    expect(questionBefore(room.questions, at(2))).toBe(0)
    expect(questionBefore(room.questions, at(0))).toBeUndefined()
    expect(questionBefore(room.questions, SUMMARY)).toBe(2)
  })

  it('stepAfterCast: the next question while another is votable, else the summary', () => {
    expect(stepAfterCast(roomOf(['open', 'toOpen', 'open']).questions, 0)).toEqual(at(1))
    // Nothing else votable: the summary, though questions follow on the walk.
    expect(stepAfterCast(roomOf(['open', 'toOpen', 'toOpen']).questions, 0)).toEqual(SUMMARY)
    // Read after the cast, the question itself is cast and no longer votable.
    expect(stepAfterCast(roomOf([['open', 'recorded'], 'open']).questions, 0)).toEqual(at(1))
  })

  it('sameStep compares the step and its question', () => {
    expect(sameStep(at(1), at(1))).toBe(true)
    expect(sameStep(at(1), at(2))).toBe(false)
    expect(sameStep(SUMMARY, { name: 'summary' })).toBe(true)
    expect(sameStep(SUMMARY, at(0))).toBe(false)
    expect(sameStep(null, at(0))).toBe(false)
    expect(sameStep(null, null)).toBe(true)
  })

  it('walkQuestionState: a vote that did not start paused reads its paused questions as paused', () => {
    expect(walkQuestionState('toOpen', 'PAUSED', false)).toBe('paused')
    expect(walkQuestionState('toOpen', 'PAUSED', true)).toBe('toOpen')
    expect(walkQuestionState('toOpen', 'READY', false)).toBe('toOpen')
    expect(walkQuestionState('open', 'PAUSED', false)).toBe('open')
  })
})

describe('deriveVoterScreen: a question of the walk', () => {
  it('lands on the first votable question, and keeps the step the voter is on', () => {
    expect(screen()).toEqual(question(0))
    expect(screen({}, { step: at(2) })).toEqual(question(2))
    expect(screen(qbq(LIVE))).toEqual(question(2))
  })

  it('a closed, cast or not opened question is read-only', () => {
    expect(screen(qbq(LIVE), { step: at(0) })).toEqual(question(0, false))
    expect(screen(qbq(LIVE), { step: at(3) })).toEqual(question(3, false))
    const missed = roomOf(['closed', 'open'])
    expect(screen(qbq(missed), { step: at(0) })).toEqual(question(0, false))
  })

  it('a locked question stays votable: its notice and "Try again" are the screen', () => {
    expect(screen(qbq(roomOf([['open', 'pending'], 'toOpen'])))).toEqual(question(0))
  })

  it('a paused question is read-only, and a whole pause lands on the summary', () => {
    const paused = roomOf(['paused', 'open'])
    expect(screen(qbq(paused), { step: at(0) })).toEqual(question(0, false))
    expect(screen(qbq(roomOf(['paused', 'paused'], 'paused'), { status: 'PAUSED', wholePause: true }))).toEqual({
      kind: 'summary',
    })
  })

  it('a question that opens or closes changes in place: the voter is not moved', () => {
    const before = roomOf(['open', 'toOpen'])
    expect(screen(qbq(before), { step: at(1) })).toEqual(question(1, false))
    expect(screen(qbq(roomOf(['open', 'open'])), { step: at(1) })).toEqual(question(1))
    expect(screen(qbq(roomOf(['closed', 'open'])), { step: at(0) })).toEqual(question(0, false))
  })

  it('the summary, by the voter, or when nothing is left to vote', () => {
    expect(screen({}, { step: SUMMARY })).toEqual({ kind: 'summary' })
    expect(
      screen(
        qbq(
          roomOf([
            ['open', 'recorded'],
            ['closed', 'recorded', 1],
          ])
        )
      )
    ).toEqual({ kind: 'summary' })
  })

  it('a question the check leaves the voter out of is not on the walk', () => {
    const room = roomOf(['open', 'open'])
    room.questions[0] = { ...room.questions[0], eligible: false }
    expect(screen(qbq(room))).toEqual(question(1))
    expect(screen(qbq(room), { step: at(0) })).toEqual(question(1))
  })
})

describe('deriveVoterScreen: a together vote keeps its screens', () => {
  const together = (room: RoomFacts, over: Partial<VoterFacts> = {}) => ({ room, openSetTogether: true, ...over })

  it('the open set, on one screen', () => {
    expect(screen(together(OPEN3))).toEqual({ kind: 'roomSet', set: [0, 1, 2] })
  })

  it('every question on one screen once one is not open, or the vote is paused as a whole', () => {
    expect(screen(together(roomOf(['open', 'open', 'closed']), { allQuestions: true }))).toEqual({ kind: 'roomAll' })
    // A set cast in part lists every question too.
    expect(screen(together(roomOf([['open', 'recorded'], 'open', 'open'])))).toEqual({ kind: 'roomAll' })
    expect(screen(together(OPEN3, { allQuestions: true, wholePause: true }))).toEqual({ kind: 'roomAll' })
  })

  it('voted once nothing is left to cast', () => {
    const cast = roomOf([
      ['open', 'recorded'],
      ['open', 'recorded'],
    ])
    expect(screen(together(cast))).toEqual({ kind: 'voted' })
    expect(screen(together(cast, { allQuestions: true }))).toEqual({ kind: 'voted' })
  })

  it('every question on one screen keeps that screen while a cast is sent', () => {
    expect(screen(together(OPEN3, { allQuestions: true, voting: true }))).toEqual({ kind: 'roomAll' })
  })
})

describe('castOutcomeOf: what one question cast left', () => {
  const read = (over: Partial<Parameters<typeof castOutcomeOf>[0]> = {}) =>
    castOutcomeOf({
      relayed: false,
      dropped: false,
      heldBefore: false,
      onChainBefore: false,
      onChainNow: false,
      unconfirmed: false,
      ...over,
    })

  it('landed: the relay of this cast confirmed the question, and nothing else of its own does', () => {
    expect(read({ relayed: true })).toBe('landed')
    expect(read({ relayed: true, dropped: true })).toBe('landed')
    expect(read({ dropped: true })).toBe('dropped')
  })

  it('landed: relayed though another question of the same cast failed, never another device', () => {
    expect(read({ relayed: true, unconfirmed: true })).toBe('landed')
    expect(read({ relayed: true, onChainNow: true })).toBe('landed')
  })

  it('landed: on chain after a held transaction or an unknown outcome of ours', () => {
    expect(read({ onChainNow: true, heldBefore: true })).toBe('landed')
    expect(read({ onChainNow: true, unconfirmed: true })).toBe('landed')
  })

  it('voted elsewhere: on chain now, not before, with nothing of ours in flight', () => {
    expect(read({ onChainNow: true })).toBe('votedElsewhere')
    expect(read({ onChainNow: true, onChainBefore: true })).toBe('failed')
  })

  it('dropped, unknown, or failed', () => {
    expect(read({ dropped: true })).toBe('dropped')
    expect(read({ unconfirmed: true })).toBe('unknown')
    expect(read()).toBe('failed')
  })
})

describe('lateCastOf: the voter pressed "Vote" as the organiser closed the question', () => {
  const ENDED_AT = Date.parse('2026-06-01T12:00:00.000Z')
  const refused = {
    castQuestionId: 'q2',
    castFailedAt: ENDED_AT + 5_000,
  }

  it('refused after the question ended, or within the clock tolerance before it', () => {
    expect(lateCastOf('pending', 'q2', refused, ENDED_AT)).toBe(true)
    expect(
      lateCastOf('pending', 'q2', { ...refused, castFailedAt: ENDED_AT - VOTER_CLOCK_TOLERANCE_MS }, ENDED_AT)
    ).toBe(true)
    expect(
      lateCastOf('pending', 'q2', { ...refused, castFailedAt: ENDED_AT - VOTER_CLOCK_TOLERANCE_MS - 1 }, ENDED_AT)
    ).toBe(false)
  })

  it('not for another question, no failure time, no end, or a cast that is not pending', () => {
    expect(lateCastOf('pending', 'q2', { ...refused, castQuestionId: 'q1' }, ENDED_AT)).toBe(false)
    expect(lateCastOf('pending', 'q2', { ...refused, castFailedAt: null }, ENDED_AT)).toBe(false)
    expect(lateCastOf('pending', 'q2', refused, null)).toBe(false)
    expect(lateCastOf('recorded', 'q2', refused, ENDED_AT)).toBe(false)
  })

  it('counts for every question of a together set cast', () => {
    expect(lateCastOf('pending', 'q3', { ...refused, castQuestionId: null, castSet: ['q2', 'q3'] }, ENDED_AT)).toBe(
      true
    )
  })
})

describe('voterReducer', () => {
  it('goes to a step: a move clears the results view and the last cast sentence', () => {
    const state = local({ viewResults: true, castError: 'x', castUnconfirmed: true, uncertain: ['q1'] })
    const moved = voterReducer(state, { type: 'go', step: at(1) })
    expect(moved).toMatchObject({ step: at(1), justCast: false, viewResults: false, castError: null })
    expect(moved.castUnconfirmed).toBe(false)
    // What each question's cast left unknown stays.
    expect(moved.uncertain).toEqual(['q1'])
  })

  it('a move after a cast that landed shows the codes until the next move', () => {
    const after = voterReducer(local(), { type: 'go', step: SUMMARY, afterCast: true })
    expect(after.justCast).toBe(true)
    expect(voterReducer(after, { type: 'go', step: at(0) }).justCast).toBe(false)
    expect(voterReducer(after, { type: 'restore', step: at(0) }).justCast).toBe(false)
  })

  it('a restored history step moves the voter; null lands them again', () => {
    expect(voterReducer(local({ step: at(2) }), { type: 'restore', step: SUMMARY }).step).toEqual(SUMMARY)
    expect(voterReducer(local({ step: at(2) }), { type: 'restore', step: null }).step).toBeNull()
  })

  it('landing places the voter and changes nothing else', () => {
    const state = local({ castError: 'x', justCast: true, viewResults: true })
    expect(voterReducer(state, { type: 'land', step: at(1) })).toEqual({ ...state, step: at(1) })
  })

  it('keeps answers and memos by field name, and a new answer clears the last cast error', () => {
    let state = voterReducer(local({ castError: 'boom' }), { type: 'answer', key: '0', value: '1' })
    state = voterReducer(state, { type: 'answer', key: '1', value: ['0', '2'] })
    state = voterReducer(state, { type: 'memo', key: '1', value: 'Other' })
    expect(state).toMatchObject({ answers: { '0': '1', '1': ['0', '2'] }, memos: { '1': 'Other' }, castError: null })
  })

  it('names the question a refused cast belongs to, and does not date it as late', () => {
    const refused = voterReducer(local(), { type: 'castFailed', message: 'x', questionId: 'q2' })
    expect(refused).toMatchObject({ castQuestionId: 'q2', castFailedAt: null, castUnconfirmed: false })
  })

  it('remembers the questions the voter was seen ineligible for, until sign out', () => {
    const seen = voterReducer(local(), { type: 'ineligibleSeen', questionIds: ['q1', 'q3'] })
    expect(seen.ineligible).toEqual(['q1', 'q3'])
    expect(voterReducer(seen, { type: 'ineligibleSeen', questionIds: ['q3'] })).toBe(seen)
    expect(voterReducer(seen, { type: 'signedOut' }).ineligible).toEqual([])
  })

  it('tracks a cast', () => {
    const failed = voterReducer(local(), { type: 'castFailed', message: 'Your vote could not be cast: x' })
    expect(failed.castError).toBe('Your vote could not be cast: x')
    expect(voterReducer(failed, { type: 'castStarted' }).castError).toBeNull()
    expect(voterReducer(failed, { type: 'castSucceeded' })).toMatchObject({ castDone: true, castError: null })
  })

  it('a cast that leaves nothing to cast clears the unknown outcome of the questions it sent', () => {
    const started = voterReducer(local({ uncertain: ['q1', 'q2'] }), {
      type: 'castStarted',
      questionId: 'q1',
      questionIds: ['q1'],
    })
    expect(voterReducer(started, { type: 'castSucceeded' }).uncertain).toEqual(['q2'])
  })

  it('keeps when the last failed cast was refused, for the late-cast check', () => {
    const failed = voterReducer(local(), { type: 'castFailed', message: 'x', at: 1_000 })
    expect(failed.castFailedAt).toBe(1_000)
    expect(voterReducer(local(), { type: 'castFailed', message: 'x' }).castFailedAt).toBeNull()
  })

  it('a cast with an unknown outcome stores no failure time', () => {
    const unknown = voterReducer(local(), { type: 'castFailed', message: 'x', unconfirmed: true, at: 1_000 })
    expect(unknown.castFailedAt).toBeNull()
  })

  it('a new cast clears the last failure time', () => {
    const failed = voterReducer(local(), { type: 'castFailed', message: 'x', at: 1_000 })
    expect(voterReducer(failed, { type: 'castStarted' }).castFailedAt).toBeNull()
    expect(voterReducer(failed, { type: 'go', step: { name: 'summary' } }).castFailedAt).toBe(1_000)
  })

  it('remembers whether a failed cast could not learn its outcome, until the next cast or answer', () => {
    const unknown = voterReducer(local(), { type: 'castFailed', message: 'x', unconfirmed: true })
    expect(unknown.castUnconfirmed).toBe(true)
    expect(voterReducer(local(), { type: 'castFailed', message: 'x' }).castUnconfirmed).toBe(false)
    expect(voterReducer(unknown, { type: 'castStarted' }).castUnconfirmed).toBe(false)
    expect(voterReducer(unknown, { type: 'answer', key: '0', value: '1' }).castUnconfirmed).toBe(false)
    expect(voterReducer(unknown, { type: 'signedOut' }).castUnconfirmed).toBe(false)
  })

  it('keeps what a cast sent, so an answer typed later never shows as landed', () => {
    const started = voterReducer(local({ answers: { '0': '1' } }), { type: 'castStarted' })
    expect(started.sent).toEqual({ '0': '1' })
    const later = voterReducer(started, { type: 'answer', key: '0', value: '0' })
    expect(voterReducer(later, { type: 'castLanded', keys: ['0'], questionIds: ['q1'] }).landed).toEqual({ '0': '1' })
  })

  it('sets the results and receipt flags', () => {
    const results = voterReducer(local(), { type: 'viewResults', on: true })
    expect(results.viewResults).toBe(true)
    expect(voterReducer(results, { type: 'checkReceipt' })).toMatchObject({ checkReceipt: true, viewResults: false })
    expect(voterReducer({ ...results, checkReceipt: true }, { type: 'leaveReceipt' })).toMatchObject({
      checkReceipt: false,
    })
  })

  it('a cast closes any results view', () => {
    expect(voterReducer(local({ viewResults: true }), { type: 'castStarted' }).viewResults).toBe(false)
  })

  it('signing out forgets everything, the step and answers included', () => {
    const state = local({ answers: { '0': '1' }, memos: { '0': 'x' }, step: SUMMARY, castDone: true, justCast: true })
    expect(voterReducer(state, { type: 'signedOut' })).toEqual(initialVoterState)
    expect(voterReducer(state, { type: 'signedOut', notice: 'sessionExpired' }).notice).toBe('sessionExpired')
  })
})

describe('history.state mirroring', () => {
  it('stores the step only, next to what the page already keeps there', () => {
    expect(historyStateFor({ other: 1 }, at(2))).toEqual({ other: 1, voterStep: at(2) })
    expect(historyStateFor(null, SUMMARY)).toEqual({ voterStep: SUMMARY })
  })

  it('reads a step of the walk back, and nothing else', () => {
    expect(stepFromHistory({ voterStep: at(1) })).toEqual(at(1))
    expect(stepFromHistory({ voterStep: { name: 'summary' } })).toEqual(SUMMARY)
    expect(stepFromHistory({ voterStep: { name: 'question', index: -1 } })).toBeNull()
    expect(stepFromHistory({ voterStep: { name: 'question', index: '1' } })).toBeNull()
    // Steps of the old ballot, in an entry kept from before.
    expect(stepFromHistory({ voterStep: { name: 'welcome' } })).toBeNull()
    expect(stepFromHistory({ voterStep: { name: 'review' } })).toBeNull()
    expect(stepFromHistory(null)).toBeNull()
  })
})

describe('verifyReceipt (anonymous census)', () => {
  it('shows its own screen from any state that links to it, and the screen underneath comes back', () => {
    expect(screen({ status: 'ENDED', connected: false }, { verifyReceipt: true })).toEqual({ kind: 'verifyReceipt' })
    expect(screen({ status: 'ENDED', connected: false }, { verifyReceipt: true, viewResults: true })).toEqual({
      kind: 'verifyReceipt',
    })
    expect(screen({}, { verifyReceipt: true, step: SUMMARY })).toEqual({ kind: 'verifyReceipt' })
    expect(screen({}, { step: SUMMARY })).toEqual({ kind: 'summary' })
  })

  it('never interrupts a cast in flight', () => {
    expect(screen({ voting: true }, { verifyReceipt: true })).toEqual({ kind: 'sending' })
  })

  it('is set and cleared by its own action and cleared by signing out', () => {
    const open = voterReducer(local(), { type: 'verifyReceipt', on: true })
    expect(open.verifyReceipt).toBe(true)
    expect(voterReducer(open, { type: 'verifyReceipt', on: false }).verifyReceipt).toBe(false)
    expect(voterReducer(open, { type: 'signedOut' }).verifyReceipt).toBe(false)
  })
})

describe('question facts', () => {
  it('isRoomVisible: open, or cast whatever came of it', () => {
    const room = roomOf([['closed', 'recorded', 1], ['closed', 'none', 1], 'open', 'paused', ['closed', 'late', 1]])
    expect(room.questions.map((entry) => isRoomVisible(entry))).toEqual([true, false, true, false, true])
    expect(isRoomVisible({ ...room.questions[2], eligible: false })).toBe(false)
  })

  it('roomGroup: open, not cast, and the voter may vote it', () => {
    const room = roomOf(['open', ['open', 'recorded'], 'toOpen', 'open'])
    room.questions[3] = { ...room.questions[3], eligible: false }
    expect(roomGroup(room.questions)).toEqual([0])
  })

  it('nothing is left once every question this voter may vote, canceled ones aside, is cast', () => {
    expect(nothingLeftToCast(roomOf([['open', 'recorded'], 'canceled']).questions)).toBe(true)
    expect(
      nothingLeftToCast(
        roomOf([
          ['open', 'lost'],
          ['closed', 'authorised', 1],
        ]).questions
      )
    ).toBe(true)
    expect(nothingLeftToCast(roomOf([['open', 'recorded'], 'toOpen']).questions)).toBe(false)
    expect(
      nothingLeftToCast(
        roomOf([
          ['open', 'recorded'],
          ['closed', 'unknown', 1],
        ]).questions
      )
    ).toBe(false)
    expect(nothingLeftToCast(roomOf(['canceled']).questions)).toBe(false)
  })
})

const q = (over: Partial<VotingProcessQuestion>): VotingProcessQuestion =>
  ({
    id: 'q',
    title: { default: 'Q' },
    choices: [
      { title: { default: 'A' }, value: 0 },
      { title: { default: 'B' }, value: 1 },
      { title: { default: 'C' }, value: 2 },
    ],
    ...over,
  }) as VotingProcessQuestion
const single = q({
  type: 'singlechoice',
  ballotProtocol: {
    maxCount: 1,
    maxValue: 2,
    maxVoteOverwrites: 0,
    costExponent: 1,
    uniqueValues: false,
    maxTotalCost: 0,
    costFromWeight: false,
  },
})
const multiple = (min: number, max: number) =>
  q({
    type: 'multichoice',
    typeSetup: { maxChoices: max, minChoices: min, uniqueChoices: false },
    ballotProtocol: {
      maxCount: 3,
      maxValue: 1,
      maxVoteOverwrites: 0,
      costExponent: 1,
      uniqueValues: false,
      maxTotalCost: max,
      costFromWeight: false,
    },
  })
// A pick-slot multiple choice whose protocol reserves abstain values: the SDK accepts choosing nothing.
const blankable = q({
  type: 'multichoice',
  typeSetup: { maxChoices: 2, minChoices: 0, uniqueChoices: false },
  ballotProtocol: {
    maxCount: 2,
    maxValue: 4,
    maxVoteOverwrites: 0,
    costExponent: 1,
    uniqueValues: true,
    maxTotalCost: 0,
    costFromWeight: false,
  },
})
const ranked = q({
  metadata: { type: { name: 'ranked' } },
  ballotProtocol: {
    maxCount: 3,
    maxValue: 2,
    maxVoteOverwrites: 0,
    costExponent: 1,
    uniqueValues: true,
    maxTotalCost: 0,
    costFromWeight: false,
  },
})

describe('isAnswered', () => {
  it('single choice: one value', () => {
    expect(isAnswered(single, '1')).toBe(true)
    expect(isAnswered(single, '')).toBe(false)
    expect(isAnswered(single, undefined)).toBe(false)
  })

  it('multiple choice: a count within the question range, chosen on purpose', () => {
    expect(isAnswered(multiple(1, 2), ['0'])).toBe(true)
    expect(isAnswered(multiple(1, 2), ['0', '1', '2'])).toBe(false)
    expect(isAnswered(multiple(1, 2), [])).toBe(false)
    // Picking nothing is never an answer, whatever the minimum: it is an abstention.
    expect(isAnswered(blankable, [])).toBe(false)
    expect(isAnswered(blankable, '')).toBe(false)
    expect(isAnswered(blankable, ['1'])).toBe(true)
    expect(isAnswered(multiple(0, 2), [])).toBe(false)
    expect(isAnswered(multiple(0, 2), ['0'])).toBe(true)
  })

  it('multiple choice: the blank choice is an answer alone, under any minimum, and never with others', () => {
    const base = multiple(2, 3)
    const withBlank = {
      ...base,
      choices: [...base.choices.slice(0, 2), { ...base.choices[2], blank: true }],
    } as VotingProcessQuestion
    expect(isAnswered(withBlank, ['2'])).toBe(true)
    expect(isAnswered(withBlank, ['0'])).toBe(false)
    // Blank with another choice is refused by the API, even inside the range.
    expect(isAnswered(withBlank, ['0', '2'])).toBe(false)
    expect(isAnswered(withBlank, ['0', '1'])).toBe(true)
    expect(isAnswered(base, ['2'])).toBe(false)
  })

  it('ranked: every position filled', () => {
    expect(isAnswered(ranked, ['2', '0', '1'])).toBe(true)
    expect(isAnswered(ranked, ['2', '', '1'])).toBe(false)
    expect(isAnswered(ranked, ['2', '0'])).toBe(false)
  })

  it('approval: one at least and no more than its cap (gate F10)', () => {
    const approval = q({
      metadata: { type: { name: 'approval' } },
      typeSetup: { maxChoices: 2, minChoices: 1, uniqueChoices: false },
    })
    expect(isAnswered(approval, ['0'])).toBe(true)
    expect(isAnswered(approval, ['0', '2'])).toBe(true)
    expect(isAnswered(approval, ['0', '1', '2'])).toBe(false)
    expect(isAnswered(approval, [])).toBe(false)
  })

  it('approval: a cap is reported only when it is below the options (gate F10)', () => {
    const approval = (maxChoices?: number) =>
      q({ metadata: { type: { name: 'approval' } }, typeSetup: { maxChoices, minChoices: 1, uniqueChoices: false } })
    expect(approvalCap(approval(2))).toBe(2)
    expect(approvalCap(approval(3))).toBeUndefined()
    // A secret multiple choice's blank group is no option: every option may still be approved of.
    const withBlankGroup = {
      ...approval(3),
      choices: [
        ...approval(3).choices,
        { title: { default: 'Blank vote' }, value: 3, blank: true },
        { title: { default: 'Blank vote' }, value: 4, blank: true },
      ],
    } as VotingProcessQuestion
    expect(approvalCap(withBlankGroup)).toBeUndefined()
    expect(approvalCap(approval())).toBeUndefined()
    expect(approvalCap(single)).toBeUndefined()
  })

  // Gate-2 N4: the flow's rule is the only guard on an approval's cap, so it is pinned to the SDK's own range, the
  // number its fields and badge read, for every way a question can declare that cap.
  it('approval: answered exactly when max(min, 1) <= count <= max of questionSelectionRange (gate-2 N4)', () => {
    const protocol = (maxTotalCost: number, minTotalCost?: number) => ({
      maxCount: 3,
      maxValue: 1,
      maxVoteOverwrites: 0,
      costExponent: 1,
      uniqueValues: false,
      maxTotalCost,
      costFromWeight: false,
      minTotalCost,
    })
    const approvals = [
      q({
        metadata: { type: { name: 'approval' } },
        typeSetup: { maxChoices: 1, minChoices: 1, uniqueChoices: false },
      }),
      q({
        metadata: { type: { name: 'approval' } },
        typeSetup: { maxChoices: 2, minChoices: 1, uniqueChoices: false },
      }),
      q({ metadata: { type: { name: 'approval' } } }),
      q({ metadata: { type: { name: 'approval' } }, ballotProtocol: protocol(2) }),
      // An approval inferred from a raw protocol whose minimum the encoder refuses to go below.
      q({ ballotProtocol: protocol(3, 2) }),
    ] as VotingProcessQuestion[]
    expect(approvals.map((question) => tryInferQuestionBallotType(question))).toEqual(
      Array(5).fill(BallotType.Approval)
    )
    expect(approvals.map((question) => questionSelectionRange(question).max)).toEqual([1, 2, 3, 2, 3])
    expect(questionSelectionRange(approvals[4]).min).toBe(2)
    for (const question of approvals) {
      const { min, max } = questionSelectionRange(question)
      for (let count = 0; count <= question.choices.length; count++) {
        const answer = question.choices.slice(0, count).map((choice) => String(choice.value))
        expect(isAnswered(question, answer)).toBe(count >= Math.max(min, 1) && count <= max)
      }
    }
  })

  it('approval: the encoder takes a selection over the cap, which is why the rule above guards it (gate-2 N4)', () => {
    const approval = q({
      metadata: { type: { name: 'approval' } },
      typeSetup: { maxChoices: 2, minChoices: 1, uniqueChoices: false },
    })
    // If this ever throws, the encoder guards the cap too: say so in the comment on the approval rule.
    expect(() => encodeQuestionSelections(approval, [0, 1, 2])).not.toThrow()
    expect(isAnswered(approval, ['0', '1', '2'])).toBe(false)
  })

  it('budget and quadratic questions are never answered here (gate F10)', () => {
    expect(isAnswered(q({ metadata: { type: { name: 'budget-based' } } }), '1')).toBe(false)
    expect(isAnswered(q({ metadata: { type: { name: 'quadratic' } } }), '1')).toBe(false)
  })

  it('a locked question counts as done; a question with no ballot type never does', () => {
    expect(isAnswered(single, undefined, true)).toBe(true)
    expect(isAnswered(q({ type: '' }), '1')).toBe(false)
  })
})

describe('isEmptyAnswer', () => {
  it.each([
    [undefined, true],
    ['', true],
    [[], true],
    [['', ''], true],
    [['1'], false],
    ['1', false],
  ])('%j is empty: %s', (answer, empty) => {
    expect(isEmptyAnswer(answer)).toBe(empty)
  })
})

describe('splitGroupCast', () => {
  it('sends the answered, skips the empty, and holds back what was started and is not valid', () => {
    const answers = { '0': '1', '1': '', '2': ['1'] }
    expect(splitGroupCast([0, 1, 2], [true, false, false], answers)).toEqual({ send: [0], skip: [1], incomplete: [2] })
  })

  it('skips a question with nothing picked, a min-0 multiple choice cleared included', () => {
    expect(splitGroupCast([0, 1, 2], [true, false, false], { '0': '1', '1': [], '2': '' })).toEqual({
      send: [0],
      skip: [1, 2],
      incomplete: [],
    })
  })
})

describe('chainRecordOf (gate-2 N2)', () => {
  const record = (over: Partial<Parameters<typeof chainRecordOf>[0]> = {}) =>
    chainRecordOf({ onChain: false, status: undefined, pending: false, outcomeUnknown: false, ...over })

  it('on chain wins over any status', () => {
    expect(record({ onChain: true, status: 'failed', pending: true, outcomeUnknown: true })).toBe('recorded')
  })

  it('a refused relay, a signature that never came, or a vote the chain was read without: not recorded', () => {
    // A refused relay keeps its transaction to resend, but it never reached the chain.
    expect(record({ status: 'failed', pending: true })).toBe('missing')
    expect(record({ status: 'signing' })).toBe('missing')
    expect(record({ status: 'unconfirmed' })).toBe('missing')
    expect(record()).toBe('missing')
  })

  it('a transaction whose landing was never checked, or an anonymous vote this tab cannot verify: unknown', () => {
    expect(record({ status: 'failed', pending: true, outcomeUnknown: true })).toBe('unknown')
    expect(record({ status: 'signed' })).toBe('unknown')
    expect(record({ status: 'submitting' })).toBe('unknown')
    expect(record({ status: 'confirming' })).toBe('unknown')
    // Once the SDK reads the chain again (it drops the stored transaction at the end), the answer is known.
    expect(record({ status: 'unconfirmed', outcomeUnknown: true })).toBe('missing')
  })
})

describe('sendingPhase (audit F15)', () => {
  it('is the lowest stage of the questions still in the batch', () => {
    expect(sendingPhase([])).toBe(1)
    expect(sendingPhase(['signing', 'submitting'])).toBe(1)
    expect(sendingPhase(['submitting', 'confirming'])).toBe(2)
    expect(sendingPhase(['confirming', 'confirmed'])).toBe(3)
    expect(sendingPhase(['confirmed', 'confirmed'])).toBe(3)
  })

  it('ignores failed, unconfirmed and signed questions; the automatic re-send starts at phase 2', () => {
    expect(sendingPhase(['failed', 'confirming', 'signed', undefined])).toBe(3)
    expect(sendingPhase(['submitting', 'unconfirmed'])).toBe(2)
    // A question already on chain is not in the batch of a re-send (gate F15).
    expect(batchSize(['submitting', 'unconfirmed', 'confirmed', undefined])).toBe(1)
  })
})
describe('formValuesFor', () => {
  it('builds the SDK form values from the flow, memos under `memo`', () => {
    expect(formValuesFor({ answers: { '0': '1' }, memos: {} })).toEqual({ '0': '1' })
    expect(formValuesFor({ answers: { '0': '1' }, memos: { '0': 'x' } })).toEqual({ '0': '1', memo: { '0': 'x' } })
  })
})
describe('question by question helpers', () => {
  it('roomCastOf: on chain first, then the SDK status, then a pending re-send', () => {
    expect(roomCastOf({ onChain: true, status: 'signed', pending: true })).toBe('recorded')
    expect(roomCastOf({ onChain: false, status: 'confirmed', pending: false })).toBe('recorded')
    expect(roomCastOf({ onChain: false, status: 'signed', pending: false })).toBe('authorised')
    expect(roomCastOf({ onChain: false, status: 'unconfirmed', pending: false })).toBe('lost')
    expect(roomCastOf({ onChain: false, status: 'failed', pending: true })).toBe('pending')
    expect(roomCastOf({ onChain: false, status: undefined, pending: false })).toBe('none')
  })

  it('roomCastOf: a cast whose outcome is unknown may have landed, so it is never "none" (gate-3 F3)', () => {
    expect(roomCastOf({ onChain: false, status: 'failed', pending: true, outcomeUnknown: true })).toBe('unknown')
    expect(roomCastOf({ onChain: false, status: 'submitting', pending: false })).toBe('unknown')
    expect(roomCastOf({ onChain: false, status: 'confirming', pending: false })).toBe('unknown')
    // The chain wins over any doubt.
    expect(roomCastOf({ onChain: true, status: 'failed', pending: true, outcomeUnknown: true })).toBe('recorded')
  })

  it('isRoomCast counts recorded, authorised and lost', () => {
    expect(
      (['recorded', 'authorised', 'lost', 'pending', 'none'] as RoomCast[]).map((cast) => isRoomCast({ cast }))
    ).toEqual([true, true, true, false, false])
  })
})
describe('voterReducer: question by question', () => {
  it('keeps every question a cast found voted elsewhere, once each', () => {
    let state = voterReducer(initialVoterState, { type: 'castFoundVoted', questionIds: ['q1', 'q2'] })
    expect(state.votedElsewhere).toEqual(['q1', 'q2'])
    state = voterReducer(state, { type: 'castFoundVoted', questionIds: ['q2', 'q3'] })
    expect(state.votedElsewhere).toEqual(['q1', 'q2', 'q3'])
    expect(voterReducer(state, { type: 'castFoundVoted', questionIds: ['q1'] })).toBe(state)
  })

  it('a question cast records the question it was for and never opens the receipt', () => {
    let state = voterReducer({ ...initialVoterState, answers: { '2': '0' } }, { type: 'castStarted', questionId: 'q3' })
    expect(state).toMatchObject({ castQuestionId: 'q3', sent: { '2': '0' } })
    state = voterReducer({ ...state, castError: 'x' }, { type: 'questionCastSucceeded' })
    expect(state).toMatchObject({ castDone: false, castError: null })
    // A cast that names no question clears it.
    expect(voterReducer(state, { type: 'castStarted' }).castQuestionId).toBeNull()
  })

  it('a refused cast says why on its question and sends nothing, so an earlier unknown outcome stays', () => {
    const state = voterReducer(
      { ...initialVoterState, castQuestionId: 'q1', castUnconfirmed: true, uncertain: ['q1'] },
      { type: 'castRefused', questionId: 'q2', message: 'a refusal' }
    )
    expect(state).toMatchObject({ castQuestionId: 'q2', castError: 'a refusal', castUnconfirmed: false })
    expect(state.uncertain).toEqual(['q1'])
  })

  it('a definite refusal of a later cast keeps the unknown outcome of an earlier one (only a chain record settles it)', () => {
    let state = voterReducer(initialVoterState, { type: 'castStarted', questionId: 'q2' })
    state = voterReducer(state, { type: 'castFailed', message: 'errors.vote_unconfirmed', unconfirmed: true })
    state = voterReducer(state, { type: 'castStarted', questionId: 'q2' })
    state = voterReducer(state, { type: 'castFailed', message: 'errors.vote_no_open_question' })
    expect(state).toMatchObject({ castUnconfirmed: false, uncertain: ['q2'] })
  })

  it('a refusal does not replace the unknown-outcome notice of the same question', () => {
    const unknown = {
      ...initialVoterState,
      castQuestionId: 'q2',
      castError: 'errors.vote_unconfirmed',
      castUnconfirmed: true,
    }
    expect(voterReducer(unknown, { type: 'castRefused', questionId: 'q2', message: 'a refusal' })).toEqual(unknown)
  })

  it('signing out forgets the last cast and its unknown outcomes', () => {
    const state = voterReducer({ ...initialVoterState, castQuestionId: 'q1', uncertain: ['q2'] }, { type: 'signedOut' })
    expect(state).toMatchObject({ castQuestionId: null, uncertain: [] })
  })

  it('keeps an unknown outcome per question until that question is cast, whatever is answered meanwhile (gate-3 F3)', () => {
    let state = voterReducer(initialVoterState, { type: 'castStarted', questionId: 'q2' })
    state = voterReducer(state, { type: 'castFailed', message: 'errors.vote_unconfirmed', unconfirmed: true })
    expect(state).toMatchObject({ castUnconfirmed: true, uncertain: ['q2'] })
    state = voterReducer(state, { type: 'answer', key: '2', value: '0' })
    expect(state).toMatchObject({ castUnconfirmed: false, uncertain: ['q2'] })
    state = voterReducer(state, { type: 'castStarted', questionId: 'q2' })
    state = voterReducer(state, { type: 'questionCastSucceeded' })
    expect(state.uncertain).toEqual([])
  })
})

describe('voterReducer: an open set cast, every question of it', () => {
  it('an unknown outcome is kept for every question the cast sent, and a success clears them all', () => {
    let state = voterReducer(initialVoterState, {
      type: 'castStarted',
      questionId: 'q2',
      questionIds: ['q2', 'q3'],
    })
    state = voterReducer(state, { type: 'castFailed', message: 'unknown', unconfirmed: true })
    expect(state.uncertain).toEqual(['q2', 'q3'])
    state = voterReducer(state, { type: 'questionCastSucceeded' })
    expect(state.uncertain).toEqual([])
  })

  it('a failure shows on the question it names, the first one of the set still to vote', () => {
    const state = voterReducer(initialVoterState, { type: 'castStarted', questionId: 'q2', questionIds: ['q2', 'q3'] })
    expect(voterReducer(state, { type: 'castFailed', message: 'refused', questionId: 'q3' })).toMatchObject({
      castQuestionId: 'q3',
      castError: 'refused',
    })
  })
})
describe('dropped answers: the SDK left them out of a cast', () => {
  // Whichever of the cast and the drop the flow hears first, a drop that may reopen keeps the cast open (review).
  it.each([
    ['paused', false],
    ['not_started', false],
    ['unavailable', false],
    ['zero_weight', true],
    ['signature_limit_reached', true],
    ['not_in_census', true],
    ['not_eligible', true],
    ['not_published', true],
    ['closed', true],
    ['canceled', true],
    ['some_new_reason', true],
    [undefined, true],
  ])('a drop with reason %s leaves castDone %s, in either order', (reason, done) => {
    const drop = { type: 'castDropped' as const, questions: [{ questionId: 'q2', reason }] }
    const dropFirst = voterReducer(voterReducer(initialVoterState, drop), { type: 'castSucceeded' })
    const castFirst = voterReducer(voterReducer(initialVoterState, { type: 'castSucceeded' }), drop)
    expect(dropFirst.castDone).toBe(done)
    expect(castFirst.castDone).toBe(done)
  })

  it('only a closed or canceled drop reads as closed, and only a temporary one may reopen', () => {
    expect(readsClosed({ reason: 'closed' })).toBe(true)
    expect(readsClosed({ reason: 'canceled' })).toBe(true)
    expect(readsClosed({ reason: 'paused' })).toBe(false)
    expect(readsClosed({})).toBe(false)
    expect(mayReopen({ reason: 'paused' })).toBe(true)
    expect(mayReopen({ reason: 'closed' })).toBe(false)
    expect(mayReopen({})).toBe(false)
    expect(heldByDrop({ dropped: [{ questionId: 'q2', reason: 'paused' }] })).toBe(true)
    expect(heldByDrop({ dropped: [{ questionId: 'q2', reason: 'zero_weight' }] })).toBe(false)
  })

  it('a new set of drops decides castDone again; an equal set changes nothing', () => {
    const closed = voterReducer(initialVoterState, { type: 'castSucceeded' })
    const dropped = voterReducer(closed, { type: 'castDropped', questions: [{ questionId: 'q2', reason: 'paused' }] })
    expect(dropped.castDone).toBe(false)
    expect(voterReducer(dropped, { type: 'castDropped', questions: [{ questionId: 'q2', reason: 'paused' }] })).toBe(
      dropped
    )
  })

  it('a cast starts with no dropped answers, and signing out forgets them', () => {
    const dropping = voterReducer(initialVoterState, {
      type: 'castDropped',
      questions: [{ questionId: 'q2', reason: 'paused' }],
    })
    expect(voterReducer(dropping, { type: 'castStarted', questionIds: ['q1', 'q2'] }).dropped).toEqual([])
    expect(voterReducer(dropping, { type: 'signedOut' }).dropped).toEqual([])
  })

  it('a cast forgets the answers the last one dropped from what landed', () => {
    const state = local({ landed: { '1': '0', '2': '1' }, dropped: [{ questionId: 'q2', reason: 'paused' }] })
    expect(voterReducer(state, { type: 'castStarted', unlanded: ['1'] }).landed).toEqual({ '2': '1' })
  })

  it('a cast that landed never records the question the SDK dropped from it', () => {
    const state = local({
      sent: { '0': '1', '1': '0' },
      dropped: [{ questionId: 'q2', reason: 'paused' }],
    })
    expect(voterReducer(state, { type: 'castLanded', keys: ['0', '1'], questionIds: ['q1', 'q2'] }).landed).toEqual({
      '0': '1',
    })
  })

  // q1 and q2 were cast together and q1 was dropped; q3 was not part of the cast.
  const cast: Partial<VoterLocalState> = {
    dropped: [{ questionId: 'q1', reason: 'paused' }],
    castSet: ['q1', 'q2'],
  }
  const ids = ['q1', 'q2', 'q3']
  const shownOn = (frame: VoterScreen, over: Partial<VoterLocalState> = {}, errorSaysIt = false) =>
    droppedShownOn(frame, { ...initialVoterState, ...cast, ...over }, ids, errorSaysIt)

  it('shows on the voted view, the summary and every question on one screen', () => {
    expect(shownOn({ kind: 'voted' })).toEqual(cast.dropped)
    expect(shownOn({ kind: 'summary' })).toEqual(cast.dropped)
    expect(shownOn({ kind: 'roomAll' })).toEqual(cast.dropped)
  })

  it('shows on a question of the cast, votable or read-only, and on a together set that holds one', () => {
    expect(shownOn({ kind: 'question', index: 0, votable: true })).toEqual(cast.dropped)
    expect(shownOn({ kind: 'question', index: 1, votable: false })).toEqual(cast.dropped)
    expect(shownOn({ kind: 'roomSet', set: [0, 1] })).toEqual(cast.dropped)
  })

  it('is never shown on a question outside the cast', () => {
    expect(shownOn({ kind: 'question', index: 2, votable: true })).toEqual([])
    expect(shownOn({ kind: 'question', index: 2, votable: false })).toEqual([])
  })

  it('is not shown on the states that say nothing of a cast', () => {
    expect(shownOn({ kind: 'sending' })).toEqual([])
    expect(shownOn({ kind: 'alreadyVoted' })).toEqual([])
    expect(shownOn({ kind: 'results', state: 'final' })).toEqual([])
  })

  it('is not shown when the SDK sentence already says why the cast failed', () => {
    expect(shownOn({ kind: 'voted' }, {}, true)).toEqual([])
    expect(shownOn({ kind: 'question', index: 0, votable: true }, {}, true)).toEqual([])
  })

  it('is empty when nothing was dropped', () => {
    expect(shownOn({ kind: 'voted' }, { dropped: [] })).toEqual([])
  })
})
