import type { QuestionNotVotableReason, QuestionStatus } from '@vocdoni/api-types'
import { BallotType, blankChoice, questionSelectionRange, tryInferQuestionBallotType } from '@vocdoni/ballot'
import type { QuestionState, VoteState } from '~utils/vote-state'
import { VOTER_CLOCK_TOLERANCE_MS } from './live'

/** Which results the voter would see: secret until the end, live, or the final tally. */
export type ResultsState = 'hidden' | 'provisional' | 'final'

/**
 * What the chain or the CSP holds of the voter's vote on one question. `unknown`: a cast went out and its outcome was
 * never learnt (the SDK's unknown outcome), so it may have landed. `late`: the relay refused the cast because the
 * question closed between the voter pressing the button and the relay receiving it.
 */
export type RoomCast = 'recorded' | 'authorised' | 'lost' | 'unknown' | 'pending' | 'late' | 'none'

/** One question as the voter page reads it: the organiser's state and the voter's cast. */
export type RoomQuestion = {
  id: string
  /** `deriveQuestionState`, the organiser's rule, with `walkQuestionState`'s reading of a pause. */
  state: QuestionState
  cast: RoomCast
  /** When it closed (ms epoch), when the read says. */
  endedAt: number | null
  /** The creator chose that voters see this question's result when it closes (`voterSeesQuestionResult`). */
  showsResult?: boolean
  /** False when the membership check says this voter may not vote it (`canVote`, an eligibility subset). */
  eligible?: boolean
}

/** A running vote as the voter page reads it: its derived state (`deriveVoteState`) and each question's. */
export type RoomFacts = { voteState: VoteState; questions: RoomQuestion[] }

/**
 * The one thing the voter page shows. One per screen is the walk: `question` (votable or read-only) and `summary`. A
 * together vote of two or more questions keeps its own screens: `roomSet` (its open set), `roomAll` (every question,
 * once one is not open) and `voted`.
 */
export type VoterScreen =
  | { kind: 'identify'; notice?: 'sessionExpired' }
  | { kind: 'code' }
  | { kind: 'checking' }
  // `refused`: the membership check was refused for good, so waiting or a retry will not change the screen.
  | { kind: 'unavailable'; refused?: true }
  | { kind: 'question'; index: number; votable: boolean }
  | { kind: 'summary' }
  | { kind: 'roomSet'; set: number[] }
  | { kind: 'roomAll' }
  | { kind: 'sending' }
  // A together vote with nothing left to cast while it runs: every question read-only with its vote and receipt.
  | { kind: 'voted' }
  | { kind: 'alreadyVoted' }
  | { kind: 'verifyReceipt' }
  | { kind: 'upcoming' }
  | { kind: 'closed' }
  | { kind: 'canceled' }
  | { kind: 'notEligible' }
  | { kind: 'results'; state: ResultsState }

export type VoterScreenKind = VoterScreen['kind']

/** The flow's own membership check (`useQuery(['voter-check', id, authToken])`). */
export type Membership = 'idle' | 'pending' | 'ok' | 'notInProcess' | 'sessionLost' | 'unavailable'

/** What the SDK and the flow's own reads report. Facts win over the voter's navigation. */
export type VoterFacts = {
  /** The process read is there. */
  loaded: boolean
  /** `useElection().status`: computed from the questions, UPCOMING before the start. */
  status: QuestionStatus | null
  /** Each question's state and cast, read for every vote once its process read is in. */
  room?: RoomFacts | null
  /** A together vote of two or more questions not canceled: its own screens, not the walk. */
  openSetTogether?: boolean
  /** That together vote started paused, has a question not open now, or is paused as a whole: `roomAll`. */
  allQuestions?: boolean
  /** The whole vote is paused: every question screen, the summary and `roomAll` carry the paused notice. */
  wholePause?: boolean
  /**
   * The vote is over by a clock: the scheduled end passed (a trusted device clock, or the end-instant timer), or the
   * voter check reads the process ended (the server's clock).
   */
  endedBySchedule: boolean
  /** The vote was created question by question (started paused): its results wait for each question to close. */
  byQuestion?: boolean
  /** Some question hides its tallies until the end. */
  secretUntilTheEnd: boolean
  /** The creator lets voters see the results on this page (`voterSeesResults`); off, they are never offered. */
  resultsShown: boolean
  connected: boolean
  /** A one-time code was sent and waits to be typed (CspAuthProvider step 1; the SDK does not expose it). */
  challengePending: boolean
  membership: Membership
  /** The flow's check failed and has no answer yet (it keeps retrying): `membership` stays `pending`. */
  checkFailed: boolean
  /** The SDK has published the voter's per-question state. */
  voterStateReady: boolean
  /** Every question is on chain (the SDK, or the flow's own check for a vote cast from another device). */
  hasVoted: boolean
  isAbleToVote: boolean
  /** A cast or the SDK's automatic re-send is in flight. */
  voting: boolean
  /** Per question, in order: answered by the flow's rule (`isAnswered`), locked questions counted as done. */
  answered: readonly boolean[]
}

/** An answer the SDK left out of a cast: its question was not votable now (`useElection().droppedQuestions`). */
export type DroppedAnswer = { questionId: string; reason?: string }

// react-components' `CLOSED_REASONS`, which the package does not export: the notice reads a closed or canceled question as
// "can no longer be voted".
const CLOSED_REASONS: readonly QuestionNotVotableReason[] = ['closed', 'canceled']
export const readsClosed = (drop: Pick<DroppedAnswer, 'reason'>): boolean =>
  drop.reason !== undefined && (CLOSED_REASONS as readonly string[]).includes(drop.reason)

// The reasons that pass by themselves: a pause, a start not reached, the CSP briefly unable to answer. Any other reason,
// an unknown one or none, is final.
const REOPENING_REASONS: readonly QuestionNotVotableReason[] = ['paused', 'not_started', 'unavailable']
export const mayReopen = (drop: Pick<DroppedAnswer, 'reason'>): boolean =>
  drop.reason !== undefined && (REOPENING_REASONS as readonly string[]).includes(drop.reason)

/** A cast held open by a dropped answer that may still be cast. */
export const heldByDrop = (local: Pick<VoterLocalState, 'dropped'>): boolean => local.dropped.some(mayReopen)

/** Where the voter is on the walk. Only this is mirrored to `history.state`; answers never leave memory. */
export type VoterStep = { name: 'question'; index: number } | { name: 'summary' }

export const SUMMARY: VoterStep = { name: 'summary' }

/** A question's answer as the SDK form holds it: one value, or a list (multiple, approval, ranked ordering). */
export type Answer = string | string[]

export type VoterLocalState = {
  /** Where the voter is on the walk: null until the landing rule places them, and after a sign-out. */
  step: VoterStep | null
  /** The screen follows a cast that landed: an anonymous census shows its codes there until the voter moves. */
  justCast: boolean
  /** Keyed by the question's index as a string, as the SDK form names its fields. */
  answers: Record<string, Answer>
  /** Free-text memos of open-value choices, keyed by question index (the SDK's `memo.<index>` fields). */
  memos: Record<string, string>
  /** A cast of this session left nothing to cast: the head of the screen that follows thanks the voter for it. */
  castDone: boolean
  /** The answers the last cast left out (the SDK's `droppedQuestions`), kept until the next cast. Memory only. */
  dropped: readonly DroppedAnswer[]
  /** The answers of the last cast, as sent: what a cast that lands records, never an answer typed after it. */
  sent: Record<string, Answer>
  /** The answers of the casts this session landed, by question index: what a read-only voted question names. */
  landed: Record<string, Answer>
  /** The SDK's sentence for the last failed cast; kept by the flow because a poll resets the form's errors. */
  castError: string | null
  /** The last failed cast could not learn whether its votes landed (the SDK's `errors.vote_unconfirmed`). */
  castUnconfirmed: boolean
  /** When the last failed cast was refused (ms epoch), for `lateCastOf`. */
  castFailedAt: number | null
  /** "Check your vote": identify on an ended vote to reach the receipt. */
  checkReceipt: boolean
  /** "Show the results" and the other links to results. */
  viewResults: boolean
  /** "Verify your receipt" (anonymous census): the page where one receipt code is checked on the Explorer. */
  verifyReceipt: boolean
  /** The question of the last cast, so its error shows on that question only. */
  castQuestionId: string | null
  /** Every question the last cast sent (a together set's), so a refusal late counts for each. */
  castSet: readonly string[]
  /** The questions whose last cast ended with an unknown outcome (`castUnconfirmed`). */
  uncertain: readonly string[]
  /** The questions whose refused cast came after they closed (`lateCastOf`). */
  late: readonly string[]
  /** The questions a cast found already voted elsewhere, so it sent nothing for them. */
  votedElsewhere: readonly string[]
  /** The questions the voter was seen ineligible for this session: kept once the check stops saying so (after the end). */
  ineligible: readonly string[]
  notice: 'sessionExpired' | null
}

export type VoterAction =
  // The voter moves: `afterCast` when a cast that landed moves them, so the next screen shows its codes.
  | { type: 'go'; step: VoterStep; afterCast?: boolean }
  | { type: 'restore'; step: VoterStep | null }
  // The landing rule places the voter: not a move of theirs, so nothing else changes.
  | { type: 'land'; step: VoterStep }
  | { type: 'answer'; key: string; value: Answer }
  | { type: 'memo'; key: string; value: string }
  | { type: 'castStarted'; questionId?: string; questionIds?: readonly string[]; unlanded?: readonly string[] }
  | { type: 'questionCastSucceeded' }
  | { type: 'castSucceeded' }
  | { type: 'castDropped'; questions: readonly DroppedAnswer[] }
  | { type: 'castFailed'; message: string; unconfirmed?: boolean; at?: number; questionId?: string }
  | { type: 'castFoundVoted'; questionIds: readonly string[] }
  | { type: 'castLanded'; keys: readonly string[]; questionIds: readonly string[] }
  | { type: 'castLate'; questionId: string }
  | { type: 'castRefused'; questionId: string; message: string }
  | { type: 'ineligibleSeen'; questionIds: readonly string[] }
  | { type: 'checkReceipt' }
  | { type: 'leaveReceipt' }
  | { type: 'viewResults'; on: boolean }
  | { type: 'verifyReceipt'; on: boolean }
  | { type: 'signedOut'; notice?: 'sessionExpired' }

/** The SDK's notice ("You have already voted") the flow gives a question whose vote is already on chain. */
export const ON_CHAIN_NOTICE = 'vote.disabled.voted'

export const initialVoterState: VoterLocalState = {
  step: null,
  justCast: false,
  answers: {},
  memos: {},
  sent: {},
  landed: {},
  castDone: false,
  dropped: [],
  castError: null,
  castUnconfirmed: false,
  castFailedAt: null,
  checkReceipt: false,
  viewResults: false,
  verifyReceipt: false,
  castQuestionId: null,
  castSet: [],
  uncertain: [],
  late: [],
  votedElsewhere: [],
  ineligible: [],
  notice: null,
}

export const voterReducer = (state: VoterLocalState, action: VoterAction): VoterLocalState => {
  switch (action.type) {
    // A move drops the last cast's sentence: it belongs to the screen it was said on. What each question's cast left
    // unknown or late stays, per question.
    case 'go':
    case 'restore':
      return {
        ...state,
        step: action.step,
        justCast: action.type === 'go' && !!action.afterCast,
        viewResults: false,
        castError: null,
        castUnconfirmed: false,
      }
    case 'land':
      return { ...state, step: action.step }
    case 'answer':
      return {
        ...state,
        answers: { ...state.answers, [action.key]: action.value },
        castError: null,
        castUnconfirmed: false,
      }
    case 'memo':
      return { ...state, memos: { ...state.memos, [action.key]: action.value } }
    case 'castStarted':
      return {
        ...state,
        castError: null,
        castUnconfirmed: false,
        castFailedAt: null,
        sent: { ...state.answers },
        dropped: [],
        // A retry that fails before the SDK republishes its drops must not read as the last cast done.
        castDone: false,
        // An answer the last cast dropped never landed: `dropped` is cleared here, so it is forgotten here too.
        landed: Object.fromEntries(Object.entries(state.landed).filter(([key]) => !action.unlanded?.includes(key))),
        viewResults: false,
        castQuestionId: action.questionId ?? null,
        castSet: action.questionIds ?? [],
      }
    case 'castLanded': {
      // `questionIds[i]` is the question of `keys[i]`; one the SDK dropped from this cast never landed.
      const kept = action.keys.filter(
        (_, i) => !state.dropped.some((drop) => drop.questionId === action.questionIds[i])
      )
      return { ...state, landed: { ...state.landed, ...Object.fromEntries(kept.map((key) => [key, state.sent[key]])) } }
    }
    case 'questionCastSucceeded': {
      const sent = castIdsOf(state)
      return {
        ...state,
        castError: null,
        castUnconfirmed: false,
        uncertain: state.uncertain.filter((questionId) => !sent.includes(questionId)),
      }
    }
    // A dropped answer that may be cast again keeps the cast open, so it does not read as the last one done.
    case 'castSucceeded': {
      const sent = castIdsOf(state)
      return {
        ...state,
        castDone: !heldByDrop(state),
        castError: null,
        castUnconfirmed: false,
        uncertain: state.uncertain.filter((questionId) => !sent.includes(questionId)),
      }
    }
    // The SDK reports its drops after the cast returns: the same drops change nothing, a new set re-decides castDone.
    case 'castDropped': {
      const same =
        action.questions.length === state.dropped.length &&
        action.questions.every(
          (drop, index) =>
            drop.questionId === state.dropped[index].questionId && drop.reason === state.dropped[index].reason
        )
      if (same) return state
      return {
        ...state,
        dropped: [...action.questions],
        castDone: state.castDone && !action.questions.some(mayReopen),
      }
    }
    case 'castFailed': {
      const unconfirmed = action.unconfirmed ?? false
      // Kept per question: a later answer clears `castUnconfirmed`, not what is known of each question's vote.
      const uncertain = [...state.uncertain, ...castIdsOf(state).filter((id) => !state.uncertain.includes(id))]
      return {
        ...state,
        castQuestionId: action.questionId ?? state.castQuestionId,
        castError: action.message,
        castUnconfirmed: unconfirmed,
        castFailedAt: unconfirmed ? null : (action.at ?? null),
        uncertain: unconfirmed ? uncertain : state.uncertain,
      }
    }
    case 'castFoundVoted': {
      const added = action.questionIds.filter((questionId) => !state.votedElsewhere.includes(questionId))
      return added.length ? { ...state, votedElsewhere: [...state.votedElsewhere, ...added] } : state
    }
    case 'castLate':
      return state.late.includes(action.questionId) ? state : { ...state, late: [...state.late, action.questionId] }
    case 'ineligibleSeen': {
      const added = action.questionIds.filter((questionId) => !state.ineligible.includes(questionId))
      return added.length ? { ...state, ineligible: [...state.ineligible, ...added] } : state
    }
    // Nothing was sent for the question, so, unlike a failed cast, what earlier casts left unknown stays as it was. An
    // unknown outcome shown on this question stays too: a refusal must not replace it.
    case 'castRefused':
      if (state.castQuestionId === action.questionId && state.castUnconfirmed) return state
      return {
        ...state,
        castQuestionId: action.questionId,
        castError: action.message,
        castUnconfirmed: false,
        castFailedAt: null,
      }
    case 'checkReceipt':
      return { ...state, checkReceipt: true, viewResults: false }
    case 'leaveReceipt':
      return { ...state, checkReceipt: false }
    case 'viewResults':
      return { ...state, viewResults: action.on }
    case 'verifyReceipt':
      return { ...state, verifyReceipt: action.on }
    case 'signedOut':
      return { ...initialVoterState, notice: action.notice ?? null }
  }
}

/** The screen's questions by index, or undefined when it is not about specific questions. */
const framedIndexesOf = (screen: VoterScreen): readonly number[] | undefined => {
  switch (screen.kind) {
    case 'question':
      return [screen.index]
    case 'roomSet':
      return screen.set
    default:
      return undefined
  }
}

// The screens that name the dropped answers. Not the states (sending, already voted, results), which say nothing of
// a cast.
const DROP_FRAMES: ReadonlySet<VoterScreenKind> = new Set<VoterScreenKind>([
  'question',
  'summary',
  'voted',
  'roomSet',
  'roomAll',
])

/**
 * The dropped answers a screen names. None when the SDK's sentence already names them (`errorSaysIt`), on a screen
 * that is not a cast's, or on a screen about questions this cast did not send.
 */
export const droppedShownOn = (
  screen: VoterScreen,
  local: Pick<VoterLocalState, 'dropped' | 'castSet'>,
  questionIds: readonly string[],
  errorSaysIt: boolean
): readonly DroppedAnswer[] => {
  if (errorSaysIt || !local.dropped.length || !DROP_FRAMES.has(screen.kind)) return []
  const framed = framedIndexesOf(screen)
  if (framed && local.castSet.length > 0 && !framed.some((index) => local.castSet.includes(questionIds[index]))) {
    return []
  }
  return local.dropped
}

/** The questions the last cast sent: a together set's, else the one question it was for. */
const castIdsOf = (state: Pick<VoterLocalState, 'castSet' | 'castQuestionId'>): readonly string[] =>
  state.castSet.length ? state.castSet : state.castQuestionId ? [state.castQuestionId] : []

const ENDED: ReadonlySet<QuestionStatus> = new Set<QuestionStatus>(['ENDED', 'RESULTS'])

/** The vote is over: its stored status, or the clock (stored statuses lag the scheduled end). */
export const isVoteOver = (facts: Pick<VoterFacts, 'status' | 'endedBySchedule'>): boolean =>
  (facts.status !== null && ENDED.has(facts.status)) || facts.endedBySchedule

/**
 * Whether the live count shows on identify: never when the creator hid the results from voters; a secret-until-the-end
 * vote hides it until the end, which is then public.
 */
export const showsLiveResults = (
  facts: Pick<VoterFacts, 'status' | 'endedBySchedule' | 'secretUntilTheEnd' | 'resultsShown'>
): boolean => facts.resultsShown && (!facts.secretUntilTheEnd || isVoteOver(facts))

// A question-by-question or staged vote keeps the results page hidden while it runs; each question's result shows on
// its own screen instead (`questionResultShown`).
const resultsStateOf = (
  facts: Pick<VoterFacts, 'status' | 'endedBySchedule' | 'secretUntilTheEnd' | 'room' | 'byQuestion'>
): ResultsState => {
  if (isVoteOver(facts)) return 'final'
  const staged = facts.room?.questions.some((question) => question.state !== 'open' && question.state !== 'canceled')
  return facts.secretUntilTheEnd || facts.byQuestion || staged ? 'hidden' : 'provisional'
}

/**
 * What one question holds of the voter's vote: on chain first, then the SDK. `outcomeUnknown`: this question's last
 * cast failed without learning whether it landed (`VoterLocalState.uncertain`). As in `chainRecordOf`, a transaction
 * that went out and was never answered is `unknown`, never "not voted".
 */
export const roomCastOf = ({
  onChain,
  status,
  pending,
  outcomeUnknown = false,
}: {
  onChain: boolean
  status: string | undefined
  pending: boolean
  outcomeUnknown?: boolean
}): RoomCast => {
  if (onChain || status === 'confirmed') return 'recorded'
  if (status === 'signed') return 'authorised'
  if (status === 'unconfirmed') return 'lost'
  if ((pending && outcomeUnknown) || status === 'submitting' || status === 'confirming') return 'unknown'
  if (pending) return 'pending'
  return 'none'
}

const CAST: ReadonlySet<RoomCast> = new Set<RoomCast>(['recorded', 'authorised', 'lost'])

/** The voter cast this question: on chain, authorised from another tab, or signed and lost. Nothing is left to vote. */
export const isRoomCast = (question: Pick<RoomQuestion, 'cast'>): boolean => CAST.has(question.cast)

/**
 * Nothing is left for this voter to cast: every question they may vote that is not canceled is cast, and at least one
 * is. A cast the chain does not hold (`lost`) counts: it cannot be cast again from here.
 */
export const nothingLeftToCast = (questions: readonly RoomQuestion[]): boolean => {
  const mine = questions.filter((question) => isRoomEligible(question) && question.state !== 'canceled')
  return mine.length > 0 && mine.every(isRoomCast)
}

/** The voter may vote this question: the check does not leave them out of it (`canVote`). */
export const isRoomEligible = (question: Pick<RoomQuestion, 'eligible'>): boolean => question.eligible !== false

const SEEN_CASTS: ReadonlySet<RoomCast> = new Set<RoomCast>(['recorded', 'authorised', 'lost', 'unknown', 'late'])

/** The voter may vote this question, and it is open now or they cast it, whatever came of the cast. */
export const isRoomVisible = (question: Pick<RoomQuestion, 'eligible' | 'state' | 'cast'>): boolean =>
  isRoomEligible(question) && (question.state === 'open' || SEEN_CASTS.has(question.cast))

/**
 * Whether a pending cast was refused after its question ended, so the close is why it did not count. `castFailedAt` is
 * dated when the cast settles, up to ~2 min after the relay refused, and a move keeps it. Within
 * `VOTER_CLOCK_TOLERANCE_MS` of the end it still counts as late: a device clock can read that far off the server's.
 */
export const lateCastOf = (
  cast: RoomCast,
  questionId: string,
  local: Pick<VoterLocalState, 'castQuestionId' | 'castFailedAt'> & Partial<Pick<VoterLocalState, 'castSet'>>,
  endedAt: number | null
): boolean =>
  cast === 'pending' &&
  (local.castQuestionId === questionId || !!local.castSet?.includes(questionId)) &&
  endedAt !== null &&
  local.castFailedAt !== null &&
  endedAt <= local.castFailedAt + VOTER_CLOCK_TOLERANCE_MS

/**
 * A question's state on the walk. A vote that did not start paused never opens questions one by one, so a paused
 * question of it is paused, whatever its vote count: `deriveQuestionState` reads one with no votes as not opened yet.
 */
export const walkQuestionState = (state: QuestionState, status: string, byQuestion: boolean): QuestionState =>
  !byQuestion && status === 'PAUSED' && state === 'toOpen' ? 'paused' : state

/**
 * The votable questions: open now, not cast by this voter, and theirs to vote. A question this voter may not vote is
 * absent: no screen, no answer, nothing to wait for.
 */
export const roomGroup = (questions: readonly RoomQuestion[]): number[] =>
  questions.flatMap((question, index) =>
    question.state === 'open' && !isRoomCast(question) && isRoomEligible(question) ? [index] : []
  )

/** The walk: the questions this voter may vote that are not canceled, by index, in agenda order. */
export const walkOf = (questions: readonly RoomQuestion[]): number[] =>
  questions.flatMap((question, index) => (isRoomEligible(question) && question.state !== 'canceled' ? [index] : []))

/** The landing rule: the first votable question, else the summary. */
export const landingStep = (questions: readonly RoomQuestion[]): VoterStep => {
  const first = roomGroup(questions)[0]
  return first === undefined ? SUMMARY : { name: 'question', index: first }
}

/** The step on screen: the voter's while it is the summary or a question of the walk, else the landing rule's. */
export const walkStep = (questions: readonly RoomQuestion[], step: VoterStep | null): VoterStep =>
  step && (step.name === 'summary' || walkOf(questions).includes(step.index)) ? step : landingStep(questions)

/** Where "Abstain on this question" and "Next" go: the walk's next question, else the summary. */
export const stepAfter = (questions: readonly RoomQuestion[], index: number): VoterStep => {
  const next = walkOf(questions).find((at) => at > index)
  return next === undefined ? SUMMARY : { name: 'question', index: next }
}

/** Where a cast that landed goes: the summary when no other question is votable, else as "Next" does. */
export const stepAfterCast = (questions: readonly RoomQuestion[], index: number): VoterStep =>
  roomGroup(questions).some((at) => at !== index) ? stepAfter(questions, index) : SUMMARY

/** "Previous question": the walk's question before this one (the summary's is the last), or undefined. */
export const questionBefore = (questions: readonly RoomQuestion[], step: VoterStep): number | undefined =>
  walkOf(questions)
    .filter((at) => step.name === 'summary' || at < step.index)
    .pop()

export const sameStep = (a: VoterStep | null, b: VoterStep | null): boolean =>
  a?.name === b?.name && (a?.name !== 'question' || (b?.name === 'question' && a.index === b.index))

/** What came of one question's cast, read from the SDK's state in the render that follows it. */
export type CastOutcome = 'landed' | 'dropped' | 'votedElsewhere' | 'unknown' | 'failed'

/**
 * The outcome of the cast of one question, read for that question alone. A failure about another question (a stored
 * vote the SDK sent again with it) never decides it. Only a vote found on chain that this device neither relayed now
 * nor held before is another device's: on a plain census the SDK also recovers the vote id of such a vote.
 */
export const castOutcomeOf = ({
  relayed,
  dropped,
  heldBefore,
  onChainBefore,
  onChainNow,
  unconfirmed,
}: {
  /** The SDK's relay confirmed the question during this cast (`voteStatus` turned 'confirmed'). */
  relayed: boolean
  /** The SDK left the question out of the cast (`droppedQuestions`). */
  dropped: boolean
  /** At the tap the SDK held a stored transaction for it, or its last cast had an unknown outcome. */
  heldBefore: boolean
  onChainBefore: boolean
  onChainNow: boolean
  /** The SDK's sentence says the outcome is unknown (`errors.vote_unconfirmed`). */
  unconfirmed: boolean
}): CastOutcome => {
  if (relayed) return 'landed'
  if (onChainNow && (heldBefore || unconfirmed)) return 'landed'
  if (onChainNow && !onChainBefore) return 'votedElsewhere'
  if (dropped) return 'dropped'
  if (unconfirmed) return 'unknown'
  return 'failed'
}

/** A together vote's screen: its open set, else every question on one screen. */
const togetherScreen = (facts: VoterFacts, room: RoomFacts): VoterScreen => {
  const { questions } = room
  if (nothingLeftToCast(questions)) return { kind: 'voted' }
  if (facts.allQuestions) return { kind: 'roomAll' }
  const group = roomGroup(questions)
  const open = questions.filter((question) => question.state === 'open' && isRoomEligible(question))
  // Every open question still to vote, two or more: the set. A set cast in part lists them all (`roomAll`).
  if (group.length < 2 || group.length !== open.length) return { kind: 'roomAll' }
  return { kind: 'roomSet', set: group }
}

/** The screen, first match wins. A connected member who can vote no question of an ongoing vote lands on `notEligible`. */
export const deriveVoterScreen = (facts: VoterFacts, asked: VoterLocalState): VoterScreen => {
  // Results the creator hid are never shown, whatever asked for them.
  const local = asked.viewResults && !facts.resultsShown ? { ...asked, viewResults: false } : asked
  if (!facts.loaded) return { kind: 'checking' }
  // Every question on one screen keeps that screen while a cast is sent: it is never remounted while the vote runs.
  if (facts.voting && !facts.allQuestions) return { kind: 'sending' }
  // One code is checked on the Explorer with no identification, from any screen that links to it ("Back" leaves).
  if (local.verifyReceipt) return { kind: 'verifyReceipt' }
  // A canceled vote wins over the voted view: if the vote is canceled after the voter casts, the page switches live.
  if (facts.status === 'CANCELED') return { kind: 'canceled' }
  if (facts.status === 'UPCOMING') return { kind: 'upcoming' }

  const results: VoterScreen = { kind: 'results', state: resultsStateOf(facts) }
  const over = isVoteOver(facts)
  if (over && !local.checkReceipt) {
    if (local.viewResults) return results
    // The room's casts and codes are complete only once the check and the SDK's state are in. A check that failed with
    // no answer shows closed instead; the wait for the SDK's state ends with a sign-out after VOTER_STATE_GRACE_MS.
    if (facts.connected && (facts.membership === 'idle' || (facts.membership === 'pending' && !facts.checkFailed))) {
      return { kind: 'checking' }
    }
    if (facts.connected && facts.membership === 'ok' && !facts.voterStateReady) return { kind: 'checking' }
    // A connected voter who cast keeps their codes. A failed cast stays closed: that screen says what it left on chain.
    const cast =
      facts.connected &&
      facts.membership === 'ok' &&
      local.castError === null &&
      !!facts.room?.questions.some(isRoomCast)
    return cast ? { kind: 'alreadyVoted' } : { kind: 'closed' }
  }
  // A question-by-question vote between two questions mixes ended and paused ones (PROCESS_UNKNOWN): not unavailable.
  if (facts.status === null || !facts.room || facts.room.questions.length === 0) return { kind: 'unavailable' }

  if (!facts.connected) {
    if (facts.challengePending) return { kind: 'code' }
    if (local.viewResults) return results
    return local.notice ? { kind: 'identify', notice: local.notice } : { kind: 'identify' }
  }
  if (facts.membership === 'idle' || facts.membership === 'pending') return { kind: 'checking' }
  if (facts.membership === 'unavailable') return { kind: 'unavailable', refused: true }
  if (facts.membership === 'sessionLost') return { kind: 'identify', notice: 'sessionExpired' }
  if (facts.membership === 'notInProcess') return { kind: 'notEligible' }
  if (!facts.voterStateReady) return { kind: 'checking' }
  const { questions, voteState } = facts.room
  // A vote the voter may vote none of, and has cast none of: the same screen as a non-member.
  if (questions.every((question) => !isRoomEligible(question)) && !questions.some(isRoomCast)) {
    return { kind: 'notEligible' }
  }
  if (over || voteState === 'closed') {
    if (local.viewResults) return results
    return questions.some(isRoomCast) ? { kind: 'alreadyVoted' } : { kind: 'closed' }
  }
  if (local.viewResults) return results
  if (facts.openSetTogether) return togetherScreen(facts, facts.room)
  // Every question of the voter's canceled: nothing is left to walk.
  if (!walkOf(questions).length) return { kind: 'notEligible' }
  const step = walkStep(questions, local.step)
  if (step.name === 'summary') return { kind: 'summary' }
  return { kind: 'question', index: step.index, votable: roomGroup(questions).includes(step.index) }
}

/** What the ballot helpers read of a question: the SDK's `Question` and the API's question both fit. */
type QuestionShape = Parameters<typeof questionSelectionRange>[0]

/**
 * Whether the answer picks the blank choice: alone it is a complete answer under any minimum, and with any other
 * choice the API refuses the ballot.
 */
export const blankPick = (question: QuestionShape, answer: string[]): 'alone' | 'mixed' | undefined => {
  const blank = blankChoice(question)
  const picked = answer.filter((value) => value !== '')
  if (!blank || !picked.includes(String(blank.value))) return undefined
  return picked.length === 1 ? 'alone' : 'mixed'
}

/**
 * Whether a question's answer is complete: the gate for "Vote". The SDK validates only the mounted field, so the flow
 * decides. A locked question (its vote is being re-sent, or signed and not castable from here) counts as done.
 */
export const isAnswered = (question: QuestionShape, answer: Answer | undefined, locked = false): boolean => {
  if (locked) return true
  const type = tryInferQuestionBallotType(question)
  // Budget and quadratic questions have no field here (the SDK would draw them as a single choice, an answer the
  // tally would misread): never answered, so never cast (gate F10).
  if (type === undefined || type === BallotType.Budget || type === BallotType.Quadratic) return false
  switch (type) {
    case BallotType.MultiChoice: {
      if (!Array.isArray(answer)) return false
      const blank = blankPick(question, answer)
      if (blank) return blank === 'alone'
      const { min, max } = questionSelectionRange(question)
      const count = answer.filter((value) => value !== '').length
      return count >= min && count <= max
    }
    case BallotType.Approval: {
      // At least one, and no more than the question's cap. Nothing else checks the cap: the SDK's approval field
      // asks for one or more and the encoder does not count them, so this rule is the only guard (gate F10, gate-2 N4).
      if (!Array.isArray(answer)) return false
      const blank = blankPick(question, answer)
      if (blank) return blank === 'alone'
      const count = answer.filter((value) => value !== '').length
      return count >= 1 && count <= questionSelectionRange(question).max
    }
    case BallotType.Ranked:
      return Array.isArray(answer) && answer.length === question.choices.length && answer.every((value) => value !== '')
    default:
      return typeof answer === 'string' && answer !== ''
  }
}

/** Whether an answer holds no choice at all: the voter has not picked anything (`undefined`, `''`, `[]`, blanks). */
export const isEmptyAnswer = (answer: Answer | undefined): boolean =>
  answer === undefined || (Array.isArray(answer) ? answer.every((value) => value === '') : answer === '')

/**
 * A together cast's group split by what the voter did. `send`: answered (a blank vote on a min-0 question included),
 * `skip`: nothing picked, an abstention that sends nothing, `incomplete`: started but not valid, which blocks the cast.
 * Answered wins over empty, so a min-0 question cleared on purpose (`[]`) is sent as a blank vote. A question that
 * cannot be cast here (`canCastHere`) is never answered, so it lands in `skip` and the others are cast without it.
 */
export const splitGroupCast = (
  group: readonly number[],
  answered: readonly boolean[],
  answers: Record<string, Answer | undefined>
): { send: number[]; skip: number[]; incomplete: number[] } => {
  const send = group.filter((index) => answered[index])
  const rest = group.filter((index) => !answered[index])
  const skip = rest.filter((index) => isEmptyAnswer(answers[String(index)]))
  return { send, skip, incomplete: rest.filter((index) => !skip.includes(index)) }
}

/** Whether this app has a field for the question's ballot: budget, quadratic and unsupported types have none. */
export const canCastHere = (question: QuestionShape): boolean => {
  const type = tryInferQuestionBallotType(question)
  return type !== undefined && type !== BallotType.Budget && type !== BallotType.Quadratic
}

/** A multiple-choice question whose range lets the voter choose nothing: the SDK accepts a blank vote. */
export const allowsBlankVote = (question: QuestionShape): boolean =>
  tryInferQuestionBallotType(question) === BallotType.MultiChoice && questionSelectionRange(question).min === 0

/** The most options an approval question lets the voter approve of, when that is fewer than its options. */
export const approvalCap = (question: QuestionShape): number | undefined => {
  if (tryInferQuestionBallotType(question) !== BallotType.Approval) return undefined
  const { max } = questionSelectionRange(question)
  return max < question.choices.length ? max : undefined
}

/** What the chain is known to hold of one question's vote (gate-2 N2): on it, not on it, or not known from here. */
export type ChainRecord = 'recorded' | 'missing' | 'unknown'

// Statuses whose outcome nobody has settled: `signed` is an anonymous vote this tab cannot verify; `submitting` and
// `confirming` are a transaction that went out and was never answered. `signing` built no transaction; `failed` and
// `unconfirmed` are answers (`unconfirmed`: signed, and the backend read the chain without it, with nothing to resend).
const OUTCOME_UNKNOWN = new Set(['signed', 'submitting', 'confirming'])

/**
 * One question's `ChainRecord`. `onChain`: the SDK or the flow's own check holds it as voted, or the voter holds its
 * vote id. `pending`: the SDK keeps its transaction to send again, after a refusal or an unknown outcome alike.
 * `outcomeUnknown`: the last cast failed because the chain could not be read (`VoterLocalState.castUnconfirmed`), so
 * a pending transaction may have landed until the SDK reads the chain again (it does when the vote ends).
 */
export const chainRecordOf = ({
  onChain,
  status,
  pending,
  outcomeUnknown,
}: {
  onChain: boolean
  status: string | undefined
  pending: boolean
  outcomeUnknown: boolean
}): ChainRecord => {
  if (onChain) return 'recorded'
  if ((pending && outcomeUnknown) || (status !== undefined && OUTCOME_UNKNOWN.has(status))) return 'unknown'
  return 'missing'
}

export type SendingPhase = 1 | 2 | 3

const IN_BATCH = new Set(['signing', 'submitting', 'confirming', 'confirmed'])

/**
 * The sending screen's phase (audit F15): the lowest stage any question still in the batch is at. `failed`,
 * `unconfirmed` and `signed` are not in the batch. Nothing known yet reads as the first phase.
 */
export const sendingPhase = (statuses: readonly (string | undefined)[]): SendingPhase => {
  const live = statuses.filter((status): status is string => !!status && IN_BATCH.has(status))
  if (!live.length || live.includes('signing')) return 1
  if (live.includes('submitting')) return 2
  return 3
}

const IN_FLIGHT = new Set(['signing', 'submitting', 'confirming'])

/**
 * How many answers the batch carries, for "Enviant les 4 respostes": the ones in flight. A question already on chain
 * reads `confirmed` from the start of a re-send after a partial cast and is not in it (gate F15).
 */
export const batchSize = (statuses: readonly (string | undefined)[]): number =>
  statuses.filter((status) => !!status && IN_FLIGHT.has(status)).length

const HISTORY_KEY = 'voterStep'

/** The `history.state` entry for a step: the step only, never an answer. */
export const historyStateFor = (current: unknown, step: VoterStep): Record<string, unknown> => ({
  ...(current && typeof current === 'object' ? (current as Record<string, unknown>) : {}),
  [HISTORY_KEY]: step,
})

/** The step a `history.state` holds, or null when it holds none, or one this flow does not take (an older flow's). */
export const stepFromHistory = (state: unknown): VoterStep | null => {
  if (!state || typeof state !== 'object') return null
  const step = (state as Record<string, unknown>)[HISTORY_KEY]
  if (!step || typeof step !== 'object') return null
  const { name, index } = step as { name?: unknown; index?: unknown }
  if (name === 'summary') return SUMMARY
  if (name === 'question' && typeof index === 'number' && Number.isInteger(index) && index >= 0) {
    return { name, index }
  }
  return null
}

/** The SDK form's values for `useQuestionsForm().vote()`: the flow's answers plus the `memo.<index>` fields. */
export const formValuesFor = (local: Pick<VoterLocalState, 'answers' | 'memos'>): Record<string, unknown> => ({
  ...local.answers,
  ...(Object.keys(local.memos).length ? { memo: { ...local.memos } } : {}),
})
