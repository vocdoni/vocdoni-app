import { useQueryClient } from '@tanstack/react-query'
import { computeProcessStatus, isSecretUntilTheEnd, resolveEndDate } from '@vocdoni/api-client'
import { isQuestionAnswered } from '@vocdoni/ballot'
import {
  electionQueryKeys,
  lockedQuestionNotice,
  resendableQuestionIds,
  useElection,
  useQuestionsForm,
  useReactComponentsLocalize,
  voteFormError,
  votableQuestionIds,
} from '@vocdoni/react-components'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { useCspAuthContext } from '~components/Process/voter/csp/CspStepsProvider'
import { isQuestionByQuestion } from '~src/types/voting-process'
import type { ProcessBrand } from '~utils/process-brand'
import { useNow } from '~utils/use-now'
import { deriveQuestionState, deriveVoteState, hasEndedBySchedule } from '~utils/vote-state'
import { voterSeesQuestionResult, voterSeesResults } from '~utils/voter-results'
import { showsOpenSetTogether } from '~utils/voter-layout'
import { VoterFlowContext, type VoterFlow } from './flow-context'
import { VOTER_CLOCK_TOLERANCE_MS, VOTER_POLL_MS, VOTER_STATE_GRACE_MS } from './live'
import { clearFormAnswer, useOwnedAnswers } from './use-owned-answers'
import { useVoterCheck, voterCheckKey } from './use-voter-check'
import {
  castOutcomeOf,
  chainRecordOf,
  deriveVoterScreen,
  droppedShownOn,
  formValuesFor,
  heldByDrop,
  historyStateFor,
  initialVoterState,
  isRoomCast,
  isRoomEligible,
  lateCastOf,
  ON_CHAIN_NOTICE,
  roomCastOf,
  roomGroup,
  splitGroupCast,
  sameStep,
  stepAfterCast,
  stepFromHistory,
  voterReducer,
  walkOf,
  walkQuestionState,
  type DroppedAnswer,
  type RoomFacts,
  type RoomQuestion,
  type VoterFacts,
  type VoterStep,
} from './voter-flow'

// The vote counts as running for the check's `canVote` only while more than this is left before its end.
const ENDS_SOON_MS = 5 * 60_000
const ENDED_STATUSES = ['ENDED', 'RESULTS', 'CANCELED']
// The localized sentences the SDK gives for a question it refused (`errors.vote_<key>`).
const NAMED_REFUSALS = [
  'no_open_question',
  'no_open_questions',
  'closed_question',
  'closed_questions',
  'not_votable_question',
  'not_votable_questions',
]

type FormErrors = Record<string, { message?: unknown } | undefined> & { root?: { vote?: { message?: unknown } } }

/**
 * What the voter can do with an open question: the SDK's lists decide `vote` and `resend`. They leave out a question
 * while its cast is sent; `sending` keeps it on the screen until `voting` ends.
 */
const actionOf = (
  question: RoomQuestion,
  inFlight: boolean,
  votable: ReadonlySet<string>,
  resendable: ReadonlySet<string>
): RoomQuestion['action'] => {
  if (question.state !== 'open' || !isRoomEligible(question)) return undefined
  if (votable.has(question.id)) return 'vote'
  if (resendable.has(question.id)) return 'resend'
  return inFlight && !isRoomCast(question) ? 'sending' : undefined
}

/**
 * The SDK's sentence for a failed `vote()`, and whether its code says the outcome is unknown. Read here, in the
 * language it was written in, so the closed screen never calls it unrecorded (gate-2 N2).
 */
const castFailureOf = (errors: FormErrors, questionCount: number) => {
  const fieldError = Array.from({ length: questionCount }, (_x, index) => errors[String(index)]?.message).find(Boolean)
  const message = String(errors.root?.vote?.message ?? fieldError ?? '')
  const formError = voteFormError(errors as Parameters<typeof voteFormError>[0])
  const unconfirmed =
    formError?.code === 'outcome_unknown' || !!formError?.failed.some((failure) => failure.code === 'outcome_unknown')
  return { message, unconfirmed }
}

/**
 * The SDK refuses a cast over eligibility before it signs anything (EligibilityChangedError, NoEligibleQuestionError).
 * With `only` both are about the questions named, so neither is dated as a refusal that came late.
 */
const isEligibilityRefusal = (message: string, localize: (key: string) => string) =>
  [
    localize('errors.vote_eligibility_changed'),
    localize('errors.vote_ineligible_question'),
    localize('errors.vote_ineligible_questions'),
  ].includes(message)

/**
 * The instant the server rendered the page (`Date.now()` in its loader, carried in the page data). The browser's first
 * render reads the clock at this instant, so it picks the screen the server picked (an upcoming vote, a scheduled
 * end); the browser's own clock takes over right after hydration.
 */
export const VoterServerNow = createContext<number | undefined>(undefined)

const subscribeNever = () => () => {}
// True on the server and while React hydrates its markup; false once the page is the browser's (and on a page the
// browser renders itself), when React renders again with the client snapshot.
const useHydrating = () =>
  useSyncExternalStore(
    subscribeNever,
    () => false,
    () => true
  )

type VoterFlowProviderProps = {
  brand: ProcessBrand
  /** The end instant passed on the page's clock (`useElectionPolling`). */
  endPassed?: boolean
  children: ReactNode
}

/**
 * The voter page's state: the facts the SDK reports, the flow's own membership check, the voter's navigation and
 * answers, and the one screen they decide (`deriveVoterScreen`). Rendered inside `ElectionProvider`, the voter's
 * `ConfirmProvider`, `QuestionsFormProvider` and `CspAuthProvider`. It renders nothing until the process read exists
 * (so `checking` for a read not loaded is never drawn); the page always seeds that read from the server.
 */
export const VoterFlowProvider = ({ brand, endPassed = false, children }: VoterFlowProviderProps) => {
  const sdkElection = useElection()
  const {
    election,
    status: sdkStatus,
    connected,
    authToken,
    check,
    clearVoter,
    voting,
    voteStatus,
    pendingVotes,
    voterQuestions,
    hasVoted,
    isAbleToVote,
    voteIds,
    weight,
    droppedQuestions,
  } = sdkElection
  const csp = useCspAuthContext()
  const { fmethods, vote } = useQuestionsForm()
  const localize = useReactComponentsLocalize()
  const queryClient = useQueryClient()
  const clock = useNow(VOTER_POLL_MS)
  const serverNow = useContext(VoterServerNow)
  const hydrating = useHydrating()
  // The page data's instant is the server's clock. A device clock far from it (one that runs ahead would close the
  // vote early for this voter, on every reload) does not decide the end: the process read, polled, does (gate F4).
  const [clockTrusted] = useState(
    () => serverNow === undefined || Math.abs(Date.now() - serverNow) <= VOTER_CLOCK_TOLERANCE_MS
  )
  // A refusal is dated on the server's timeline only when this device's clock is off: the page's instant may be a
  // minute stale (the HTML cache), which is the error a trusted clock must not inherit.
  const [serverOffset] = useState(() => (clockTrusted || serverNow === undefined ? 0 : serverNow - Date.now()))
  // The SDK reads its own clock for `status` (a vote not started yet is UPCOMING): until hydration ends, both read the
  // server's instant instead, so the server's HTML and the browser's first render agree (conformance D-24).
  const firstFrameNow = hydrating && serverNow !== undefined ? new Date(serverNow) : undefined
  const now = firstFrameNow ?? clock
  const status =
    firstFrameNow && election
      ? computeProcessStatus(election.questions, { startDate: election.startDate, now: firstFrameNow })
      : sdkStatus
  const [state, dispatch] = useReducer(voterReducer, initialVoterState)
  const { forgetAll } = useOwnedAnswers(state.answers, state.memos, dispatch)
  // Each sign out, or lost session, starts a new one: a cast that settles after it is not the next voter's to show.
  const sessionRef = useRef(0)

  const questions = election?.questions ?? []
  const id = election?.id
  const end = election ? resolveEndDate(election)?.getTime() : undefined
  const statusKey = `${sdkStatus}:${questions.map((question) => question.status).join(',')}:${end}`
  // The room reads the clock only where it can end a question or the vote. A device clock that is not trusted never
  // ends them (gate F4): the room reads it held just short of the scheduled end, and the polled statuses close it,
  // as `facts.endedBySchedule` does for the whole vote (gate-3 F4).
  const roomNow = hydrating || clockTrusted || end === undefined || now.getTime() < end ? now : new Date(end - 1)
  const running =
    status !== null && !ENDED_STATUSES.includes(status) && (end === undefined || end - roomNow.getTime() > ENDS_SOON_MS)
  const { membership, checkFailed, votedElsewhere, votedIds, ineligibleIds, endedByCheck, openByCheck } = useVoterCheck(
    {
      id,
      authToken,
      connected,
      check,
      statusKey,
      running,
    }
  )
  // The check's data goes with a lost session, so the end it read is kept for this process and end until the check
  // answers a question votable. A repaired end date is another end: it drops the latch, and the schedule decides.
  const endKey = id ? `${id}:${end}` : null
  const [endedKey, setEndedKey] = useState<string | null>(null)
  useEffect(() => {
    if (endedByCheck && endKey) setEndedKey(endKey)
    else if (openByCheck) setEndedKey(null)
  }, [endedByCheck, openByCheck, endKey])
  const endedLatched = endedByCheck || (!!endKey && endedKey === endKey)
  // A question is ineligible when the SDK says so on connect, or the check does (`canVote: false`, not `closed`).
  const ineligibleOf = (questionId: string) =>
    voteStatus[questionId] === 'ineligible' || ineligibleIds.includes(questionId)

  // The SDK publishes the voter's per-question state a moment after the check. If it never does (its own check failed
  // and it does not retry), nothing can be cast from this session: back to identification, never a wrong sentence.
  const stateMissing = membership === 'ok' && voterQuestions.length === 0
  useEffect(() => {
    if (!stateMissing) return
    const timer = setTimeout(() => {
      sessionRef.current += 1
      clearVoter()
      csp.resetFlow()
      forgetAll()
      dispatch({ type: 'signedOut', notice: 'sessionExpired' })
    }, VOTER_STATE_GRACE_MS)
    return () => clearTimeout(timer)
  }, [stateMissing]) // eslint-disable-line react-hooks/exhaustive-deps

  // A question whose vote is already on chain (a session resumed after a cast, or another device's) has nothing left
  // to answer: it is locked like the ones the SDK's own rule locks, so no route reaches its fields.
  const onChain = useCallback(
    (questionId: string) =>
      voteStatus[questionId] === 'confirmed' ||
      voterQuestions.some((entry) => entry.questionId === questionId && entry.hasVoted),
    [voteStatus, voterQuestions]
  )
  // The questions the voter was seen ineligible for this session. A check without `votableNow` forgets them once the
  // vote ends; with `reason`, not_in_census and not_eligible outlive the end.
  const ineligibleNow = questions.filter((question) => ineligibleOf(question.id)).map((question) => question.id)
  const ineligibleKey = ineligibleNow.join(',')
  useEffect(() => {
    if (ineligibleNow.length) dispatch({ type: 'ineligibleSeen', questionIds: ineligibleNow })
  }, [ineligibleKey]) // eslint-disable-line react-hooks/exhaustive-deps
  // On chain first: the flow's own notice for a confirmed question, whatever the SDK helper answers.
  const lockedNotice = useCallback(
    (questionId: string) =>
      onChain(questionId) ? ON_CHAIN_NOTICE : lockedQuestionNotice(questionId, pendingVotes, voteStatus),
    [pendingVotes, voteStatus, onChain]
  )
  // A locked question counts as done: its vote is re-sent or signed, and nothing is left to pick there.
  const answered = questions.map(
    (question, index) => !!lockedNotice(question.id) || isQuestionAnswered(question, state.answers[String(index)])
  )
  const byQuestion = !!election && isQuestionByQuestion(election)
  // Every question's state and cast, from the polled process read and the voter's state. `roomNow` is the server's
  // instant on the first frame, so server and browser pick the same screen.
  const votable = new Set(votableQuestionIds(sdkElection, roomNow))
  const resendable = new Set(resendableQuestionIds(sdkElection, roomNow))
  const room: RoomFacts | null = election
    ? {
        voteState: deriveVoteState(election, roomNow),
        questions: questions.map((question): RoomQuestion => {
          const endedAt = question.endedAt ? Date.parse(question.endedAt) || null : null
          const questionState = walkQuestionState(
            deriveQuestionState(question, election, roomNow),
            question.status,
            byQuestion
          )
          const cast = (() => {
            const base = roomCastOf({
              onChain: onChain(question.id) || !!voteIds[question.id] || votedIds.includes(question.id),
              status: voteStatus[question.id],
              pending: !!pendingVotes[question.id],
              outcomeUnknown: state.uncertain.includes(question.id),
            })
            // A refusal that came after the organiser closed the question reads as late, from its failure time alone,
            // and stays in `state.late` once seen.
            if (
              base === 'pending' &&
              (state.late.includes(question.id) || lateCastOf(base, question.id, state, endedAt))
            ) {
              return 'late' as const
            }
            return base
          })()
          // Once the vote ends a check without `votableNow` stops saying so: a question seen ineligible, not on chain,
          // stays hidden.
          const sessionHidden = !running && state.ineligible.includes(question.id) && !isRoomCast({ cast })
          const entry: RoomQuestion = {
            id: question.id,
            state: questionState,
            cast,
            endedAt,
            showsResult: voterSeesQuestionResult(question),
            // The SDK locks a question it marks 'ineligible'. The check alone hides only a question that is not open: an
            // open one the SDK did not lock is still sent, and the SDK signs it or refuses it (EligibilityChangedError).
            ...(voteStatus[question.id] === 'ineligible' ||
            (questionState !== 'open' && (ineligibleOf(question.id) || sessionHidden))
              ? { eligible: false }
              : {}),
          }
          const sent = voteStatus[question.id]
          const inFlight = voting && (sent === 'submitting' || sent === 'confirming')
          const action = actionOf(entry, inFlight, votable, resendable)
          return action ? { ...entry, action } : entry
        }),
      }
    : null
  // A vote not created question by question that is paused reads as paused as a whole: its data cannot tell it from a
  // question-by-question vote with nothing opened yet, so only the creation flag does.
  const wholePause = !!room && (room.voteState === 'paused' || (!byQuestion && status === 'PAUSED'))
  // A together vote keeps its screens while it has two or more questions not canceled; with one it is walked.
  const togetherSet =
    !!election &&
    showsOpenSetTogether(election) &&
    !!room &&
    room.questions.filter((question) => question.state !== 'canceled').length > 1
  const notAllOpen =
    !!room && room.questions.some((question) => question.state !== 'open' && question.state !== 'canceled')
  const allQuestions = togetherSet && (byQuestion || notAllOpen || wholePause)
  const walkKey = room && !togetherSet ? walkOf(room.questions).join(',') : ''
  const walk = useMemo(() => (walkKey ? walkKey.split(',').map(Number) : []), [walkKey])

  const lateIds = (room?.questions ?? []).flatMap((question) =>
    question.cast === 'late' && !state.late.includes(question.id) ? [question.id] : []
  )
  const lateKey = lateIds.join(',')
  useEffect(() => {
    lateIds.forEach((questionId) => dispatch({ type: 'castLate', questionId }))
  }, [lateKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const reopenable = heldByDrop(state)
  const facts: VoterFacts = {
    loaded: !!election,
    status,
    room,
    openSetTogether: togetherSet,
    allQuestions,
    wholePause,
    byQuestion,
    // `hydrating ||`: the first client render repeats the server's HTML, which read the server's own clock.
    // The check reads the server's clock, so an untrusted device clock does not hold the vote open.
    endedBySchedule:
      ((hydrating || clockTrusted) && (endPassed || (!!election && hasEndedBySchedule(election, now)))) || endedLatched,
    secretUntilTheEnd: !!election && isSecretUntilTheEnd(election),
    resultsShown: voterSeesResults(election?.questions),
    connected,
    challengePending: csp.currentStep === 1,
    membership,
    checkFailed,
    voterStateReady: voterQuestions.length > 0,
    // The SDK counts the vote done without a dropped answer, but one that may be cast again keeps it open: its question shows it.
    hasVoted: (hasVoted && !reopenable) || votedElsewhere,
    isAbleToVote: isAbleToVote || reopenable,
    voting,
    answered,
  }
  const screen = deriveVoterScreen(facts, state)

  // A lost session: forget the voter and go back to identification with a note (audit F5).
  useEffect(() => {
    if (membership !== 'sessionLost') return
    sessionRef.current += 1
    clearVoter()
    csp.resetFlow()
    forgetAll()
    dispatch({ type: 'signedOut', notice: 'sessionExpired' })
  }, [membership]) // eslint-disable-line react-hooks/exhaustive-deps

  // The browser's Back and Forward move between steps; history.state holds the step only. A reload starts with no
  // step: the landing rule places the voter.
  // A step left in history by a voter who signed out is not the next voter's: only an identified voter is placed.
  const identified = useRef(connected)
  identified.current = connected
  useEffect(() => {
    const page = window.location.pathname
    const onPop = (event: PopStateEvent) => {
      const step = identified.current ? stepFromHistory(event.state) : null
      // Back or Forward to another step of this page during a cast is put back: the cast settles, and says so, on its
      // question. A move that leaves the page is not held.
      if (step && window.location.pathname === page && castingRef.current && latest.current.step) {
        window.history.pushState(historyStateFor(window.history.state, latest.current.step), '')
        return
      }
      dispatch({ type: 'restore', step })
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  // The step the walk shows is stored once it is resolved, so a later change of the questions never moves the voter.
  // A layout effect, so a click on the first frame cannot land before it and be undone.
  const shownStep: VoterStep | null =
    screen.kind === 'summary'
      ? { name: 'summary' }
      : screen.kind === 'question'
        ? { name: 'question', index: screen.index }
        : null
  const stored = shownStep !== null && sameStep(shownStep, state.step)
  useLayoutEffect(() => {
    if (!shownStep || stored) return
    window.history.replaceState(historyStateFor(window.history.state, shownStep), '')
    dispatch({ type: 'land', step: shownStep })
  }, [shownStep?.name, shownStep?.name === 'question' ? shownStep.index : -1, stored]) // eslint-disable-line react-hooks/exhaustive-deps

  // Results: the process read carries the figures and keeps polling; it is read fresh when a view opens, the summary
  // included, so a provisional result counts the vote just cast.
  const freshRead = screen.kind === 'results' || screen.kind === 'summary'
  useEffect(() => {
    if (freshRead && id) void queryClient.invalidateQueries({ queryKey: electionQueryKeys.election(id) })
  }, [freshRead, id, queryClient])

  // The heading of a new screen takes the focus, but not on the first paint. A question that turns votable or
  // read-only keeps its key, so it changes in place. An open set's key is its questions.
  const screenKey =
    screen.kind === 'roomSet'
      ? `${screen.kind}:${screen.set.join(',')}`
      : 'index' in screen
        ? `${screen.kind}:${screen.index}`
        : screen.kind
  const [firstScreen] = useState(screenKey)
  const movedRef = useRef(false)
  if (screenKey !== firstScreen) movedRef.current = true
  const moved = movedRef.current

  const latest = useRef(state)
  latest.current = state
  const latestRoom = useRef(room)
  latestRoom.current = room
  const castingRef = useRef(false)
  const [casting, setCasting] = useState(false)
  const go = useCallback((step: VoterStep, afterCast = false) => {
    window.history.pushState(historyStateFor(window.history.state, step), '')
    dispatch({ type: 'go', step, afterCast })
  }, [])

  // The SDK keeps its dropped answers only until the next vote(): the flow keeps them until its own next cast. Keyed by
  // identity, as the SDK builds a new list on every cast, so a cast that drops the same questions again is kept too.
  useEffect(() => {
    if (droppedQuestions.length) dispatch({ type: 'castDropped', questions: droppedQuestions })
  }, [droppedQuestions])
  // Read the process once the cast has settled, so the room stops showing a dropped question as open. Held until then:
  // the form resets when the process read changes, and that would drop the sentence of a cast still running.
  const refetchedFor = useRef<readonly DroppedAnswer[] | null>(null)
  useEffect(() => {
    if (casting || voting || !state.dropped.length || refetchedFor.current === state.dropped || !id) return
    refetchedFor.current = state.dropped
    void queryClient.invalidateQueries({ queryKey: electionQueryKeys.election(id) })
  }, [casting, voting, state.dropped]) // eslint-disable-line react-hooks/exhaustive-deps

  // A refused cast, its sentence on the question cast. An eligibility refusal is about the questions named, and is not
  // dated: only a relay's refusal can have come after a close.
  const failCast = useCallback(
    (failure: ReturnType<typeof castFailureOf>, questionId: string) => {
      if (isEligibilityRefusal(failure.message, localize)) {
        dispatch({ type: 'castFailed', message: localize('errors.vote_ineligible_question'), questionId })
      } else {
        dispatch({ type: 'castFailed', ...failure, at: Date.now() + serverOffset, questionId })
      }
    },
    [localize, serverOffset]
  )

  // The SDK publishes what a cast did in its state (`voteStatus`, `voterQuestions`, `droppedQuestions`), so the outcome
  // is read in the render that follows the cast: a read right after `vote()` resolves can be a render behind.
  const settling = useRef<{
    index: number
    session: number
    failure: ReturnType<typeof castFailureOf>
    checkedOnChain: boolean
    heldBefore: boolean
    onChainBefore: boolean
    confirmedBefore: boolean
  } | null>(null)
  const [settleTurn, setSettleTurn] = useState(0)
  useEffect(() => {
    const cast = settling.current
    if (!cast) return
    settling.current = null
    castingRef.current = false
    setCasting(false)
    const question = questions[cast.index]
    if (!question || cast.session !== sessionRef.current) return
    const key = String(cast.index)
    const outcome = castOutcomeOf({
      relayed: voteStatus[question.id] === 'confirmed' && !cast.confirmedBefore,
      dropped: droppedQuestions.some((drop) => drop.questionId === question.id),
      heldBefore: cast.heldBefore,
      onChainBefore: cast.onChainBefore,
      onChainNow: cast.checkedOnChain || onChain(question.id),
      unconfirmed: cast.failure.unconfirmed,
    })
    if (outcome === 'landed') {
      dispatch({ type: 'castLanded', keys: [key], questionIds: [question.id] })
      const roomQuestions = room?.questions ?? []
      // The cast that leaves nothing votable is the one the summary thanks the voter for (`castDone`).
      const lastCast = !roomGroup(roomQuestions).some((at) => at !== cast.index)
      dispatch({ type: lastCast ? 'castSucceeded' : 'questionCastSucceeded' })
      // Only a voter still on the question is moved: the landing rule places them elsewhere when it is canceled.
      if (sameStep(state.step, { name: 'question', index: cast.index })) {
        go(stepAfterCast(roomQuestions, cast.index), true)
      }
    } else if (outcome === 'votedElsewhere') {
      dispatch({ type: 'castFoundVoted', questionIds: [question.id] })
    } else if (outcome === 'unknown' || outcome === 'failed') {
      failCast(cast.failure, question.id)
    }
    // The question may have closed meanwhile, and a cast that landed counts in its provisional result.
    if (id) void queryClient.invalidateQueries({ queryKey: electionQueryKeys.election(id) })
    void queryClient.invalidateQueries({ queryKey: voterCheckKey(id) })
  }, [settleTurn]) // eslint-disable-line react-hooks/exhaustive-deps

  // The questions signed or sent since the last together cast began. The SDK also marks 'confirmed', as a cast begins,
  // a question its own check finds on chain, so 'confirmed' alone does not say this device relayed it.
  const sentInCast = useRef<Set<string>>(new Set())
  useEffect(() => {
    if (!castingRef.current) return
    for (const [questionId, status] of Object.entries(voteStatus)) {
      if (status === 'signing' || status === 'submitting' || status === 'confirming') sentInCast.current.add(questionId)
    }
  }, [voteStatus])

  // A together cast that landed in part, settled as the walk's is: each question by `castOutcomeOf`, so one found on
  // chain that this device neither relayed nor held is another device's, and no answer is named for it.
  const settlingGroup = useRef<{
    members: readonly number[]
    session: number
    failure: ReturnType<typeof castFailureOf>
    checkedOnChain: readonly string[]
    before: Record<number, { heldBefore: boolean; onChainBefore: boolean; confirmedBefore: boolean }>
  } | null>(null)
  const [groupSettleTurn, setGroupSettleTurn] = useState(0)
  useEffect(() => {
    const cast = settlingGroup.current
    if (!cast) return
    settlingGroup.current = null
    castingRef.current = false
    setCasting(false)
    if (cast.session !== sessionRef.current || cast.members.some((member) => !questions[member])) return
    const outcomeOf = (member: number) => {
      const questionId = questions[member].id
      const before = cast.before[member]
      return castOutcomeOf({
        relayed:
          voteStatus[questionId] === 'confirmed' && !before.confirmedBefore && sentInCast.current.has(questionId),
        dropped: droppedQuestions.some((drop) => drop.questionId === questionId),
        heldBefore: before.heldBefore,
        onChainBefore: before.onChainBefore,
        onChainNow: cast.checkedOnChain.includes(questionId) || onChain(questionId),
        unconfirmed: cast.failure.unconfirmed,
      })
    }
    const outcomes = cast.members.map(outcomeOf)
    const landed = cast.members.filter((_, at) => outcomes[at] === 'landed')
    const elsewhere = cast.members.filter((_, at) => outcomes[at] === 'votedElsewhere')
    const stillToVote =
      cast.members.find((member) => !landed.includes(member) && !elsewhere.includes(member)) ?? cast.members[0]
    if (landed.length) {
      dispatch({
        type: 'castLanded',
        keys: landed.map(String),
        questionIds: landed.map((member) => questions[member].id),
      })
    }
    // The failure shows on the first question still to vote.
    failCast(cast.failure, questions[stillToVote].id)
    if (id) void queryClient.invalidateQueries({ queryKey: electionQueryKeys.election(id) })
    if (elsewhere.length) dispatch({ type: 'castFoundVoted', questionIds: elsewhere.map((at) => questions[at].id) })
    // Nothing of the set is left to vote, and some of it is this device's: no failure to show.
    if (landed.length && landed.length + elsewhere.length === cast.members.length) {
      dispatch({ type: 'questionCastSucceeded' })
    }
    void queryClient.invalidateQueries({ queryKey: voterCheckKey(id) })
  }, [groupSettleTurn]) // eslint-disable-line react-hooks/exhaustive-deps

  // The walk's cast: this question's answer and memo alone, named in `only`, so no other question is encoded or
  // signed. Its outcome is read for this question alone (`castOutcomeOf`).
  const castQuestion = useCallback(
    async (index: number) => {
      const question = questions[index]
      if (!question || castingRef.current || voting) return
      const key = String(index)
      // A refusal sends nothing, but never passes in silence: the question says why, as a failed cast does.
      const refuse = (message: string) => dispatch({ type: 'castRefused', questionId: question.id, message })
      if (!lockedNotice(question.id) && !isQuestionAnswered(question, latest.current.answers[key])) {
        return refuse(localize('validation.required'))
      }
      // No read holds the question, or this voter may not vote it: the generic sentence, nothing to blame on the voter.
      const target = latestRoom.current?.questions[index]
      if (!target || target.eligible === false) return refuse(localize('errors.vote_failed_unknown'))
      const session = sessionRef.current
      // What the SDK held for this question at the tap: the outcome is read against it.
      const onChainBefore = onChain(question.id)
      const confirmedBefore = voteStatus[question.id] === 'confirmed'
      const heldBefore = !!pendingVotes[question.id] || latest.current.uncertain.includes(question.id)
      castingRef.current = true
      setCasting(true)
      dispatch({
        type: 'castStarted',
        questionId: question.id,
        questionIds: [question.id],
        unlanded: latest.current.dropped.map((drop) =>
          String(questions.findIndex((entry) => entry.id === drop.questionId))
        ),
      })
      let handed = false
      try {
        const all = formValuesFor(latest.current) as Record<string, unknown> & { memo?: Record<string, string> }
        const memo = all.memo?.[key]
        const values: Record<string, unknown> = {
          [key]: all[key],
          ...(memo !== undefined ? { memo: { [key]: memo } } : {}),
        }
        fmethods.clearErrors('root')
        const result = await vote(values, { only: [question.id] })
        // A sign-out or a lost session while the cast ran: its outcome belongs to the voter who left.
        if (session !== sessionRef.current) return
        // Read before the re-check: the form resets when the process read changes, and that would drop the SDK's sentence.
        const failure = castFailureOf(fmethods.formState.errors as FormErrors, questions.length)
        const fresh = result ? null : await check().catch(() => null)
        if (session !== sessionRef.current) return
        settling.current = {
          index,
          session,
          failure,
          checkedOnChain: !!fresh?.questions.some((entry) => entry.questionId === question.id && entry.hasVoted),
          heldBefore,
          onChainBefore,
          confirmedBefore,
        }
        handed = true
        setSettleTurn((turn) => turn + 1)
      } catch (error) {
        // `vote()` reports its failures through the form, but anything it throws must still end with a sentence on
        // the question (the SDK's generic one, from an empty message), not an unhandled rejection. It holds no answer.
        console.error('Voter cast failed:', error)
        if (session === sessionRef.current) {
          dispatch({ type: 'castFailed', message: '', at: Date.now() + serverOffset, questionId: question.id })
        }
        void queryClient.invalidateQueries({ queryKey: voterCheckKey(id) })
      } finally {
        // A cast handed to the settling effect stays "casting" until its outcome is read.
        if (!handed) {
          castingRef.current = false
          setCasting(false)
        }
      }
    },
    [
      check,
      fmethods,
      id,
      localize,
      lockedNotice,
      onChain,
      pendingVotes,
      queryClient,
      questions,
      serverOffset,
      vote,
      voteStatus,
      voting,
    ]
  )

  // A together vote's cast: the votable questions the voter answered, exactly those, named in `only`. One left empty is
  // an abstention and stays open; one started and invalid refuses the cast.
  const castGroup = useCallback(async () => {
    const roomQuestions = latestRoom.current?.questions ?? []
    const group = roomGroup(roomQuestions)
    if (!group.length || castingRef.current || voting) return
    const refuse = (questionId: string, message: string) => dispatch({ type: 'castRefused', questionId, message })
    const answeredNow = questions.map(
      (question, member) =>
        !!lockedNotice(question.id) || isQuestionAnswered(question, latest.current.answers[String(member)])
    )
    const { send: askedSet, incomplete } = splitGroupCast(group, answeredNow, latest.current.answers)
    if (incomplete.length) return refuse(questions[incomplete[0]].id, localize('validation.required'))
    if (!askedSet.length) return
    const ids = askedSet.map((member) => questions[member].id)
    const session = sessionRef.current
    // What the SDK held for each question at the press: a partial outcome is read against it.
    const before = Object.fromEntries(
      askedSet.map((member) => {
        const questionId = questions[member].id
        return [
          member,
          {
            heldBefore: !!pendingVotes[questionId] || latest.current.uncertain.includes(questionId),
            onChainBefore: onChain(questionId),
            confirmedBefore: voteStatus[questionId] === 'confirmed',
          },
        ]
      })
    )
    sentInCast.current = new Set()
    castingRef.current = true
    setCasting(true)
    dispatch({
      type: 'castStarted',
      questionId: ids[0],
      questionIds: ids,
      unlanded: latest.current.dropped.map((drop) =>
        String(questions.findIndex((entry) => entry.id === drop.questionId))
      ),
    })
    let handed = false
    try {
      const all = formValuesFor(latest.current) as Record<string, unknown> & { memo?: Record<string, string> }
      const values: Record<string, unknown> = {}
      const memo: Record<string, string> = {}
      for (const member of askedSet) {
        const key = String(member)
        values[key] = all[key]
        if (all.memo?.[key] !== undefined) memo[key] = all.memo[key]
      }
      if (Object.keys(memo).length) values.memo = memo
      fmethods.clearErrors('root')
      const result = await vote(values, { only: ids })
      if (session !== sessionRef.current) return
      const failure = castFailureOf(fmethods.formState.errors as FormErrors, questions.length)
      const fresh = result === false ? await check().catch(() => null) : null
      if (session !== sessionRef.current) return
      if (result === false) {
        // The SDK publishes each question's status in its state, a render after `vote()` resolves.
        settlingGroup.current = {
          members: askedSet,
          session,
          failure,
          checkedOnChain: (fresh?.questions ?? []).filter((entry) => entry.hasVoted).map((entry) => entry.questionId),
          before,
        }
        handed = true
        setGroupSettleTurn((turn) => turn + 1)
      } else {
        dispatch({ type: 'castLanded', keys: askedSet.map(String), questionIds: ids })
        // The cast that leaves nothing to cast is the one the voted view thanks the voter for (`castDone`).
        const lastCast = roomQuestions.every(
          (entry, member) =>
            !isRoomEligible(entry) || entry.state === 'canceled' || isRoomCast(entry) || askedSet.includes(member)
        )
        dispatch({ type: lastCast ? 'castSucceeded' : 'questionCastSucceeded' })
        if (id) void queryClient.invalidateQueries({ queryKey: electionQueryKeys.election(id) })
        void queryClient.invalidateQueries({ queryKey: voterCheckKey(id) })
      }
    } catch (error) {
      console.error('Voter cast failed:', error)
      if (session === sessionRef.current) dispatch({ type: 'castFailed', message: '', at: Date.now() + serverOffset })
      void queryClient.invalidateQueries({ queryKey: voterCheckKey(id) })
    } finally {
      // A cast handed to the settling effect stays "casting" until its outcome is read.
      if (!handed) {
        castingRef.current = false
        setCasting(false)
      }
    }
  }, [
    check,
    fmethods,
    id,
    localize,
    lockedNotice,
    onChain,
    pendingVotes,
    queryClient,
    questions,
    serverOffset,
    vote,
    voteStatus,
    voting,
  ])

  const signOut = useCallback(() => {
    sessionRef.current += 1
    clearVoter()
    csp.resetFlow()
    forgetAll()
    dispatch({ type: 'signedOut' })
  }, [clearVoter, csp, forgetAll])

  if (!election) return null

  // The SDK's own sentence names a question it refused as not open, closed or votable, and the drop notice stays behind it.
  const namesRefusal =
    state.castError !== null && NAMED_REFUSALS.map((key) => localize(`errors.vote_${key}`)).includes(state.castError)
  const shownDropped = droppedShownOn(
    screen,
    state,
    questions.map((question) => question.id),
    namesRefusal
  )
  const flow: VoterFlow = {
    screen,
    moved,
    election,
    brand,
    facts,
    state,
    weight,
    weighted: election.census?.weighted === true,
    anonymous: election.census?.anonymous === true,
    voteIds,
    lockedNotice,
    statuses: questions.map((question) => voteStatus[question.id]),
    dropped: questions.flatMap((question, index) => {
      const entry = shownDropped.find((item) => item.questionId === question.id)
      return entry ? [{ index, reason: entry.reason }] : []
    }),
    chain: questions.map((question) =>
      chainRecordOf({
        onChain: onChain(question.id) || !!voteIds[question.id] || votedIds.includes(question.id),
        status: voteStatus[question.id],
        pending: !!pendingVotes[question.id],
        outcomeUnknown: state.uncertain.includes(question.id),
      })
    ),
    walk,
    goTo: (step) => {
      if (!castingRef.current) go(step)
    },
    clearAnswer: (index) => clearFormAnswer(fmethods, String(index)),
    castQuestion,
    castGroup,
    casting,
    signOut,
    showResults: (on) => dispatch({ type: 'viewResults', on }),
    recheck: () => {
      if (connected) void queryClient.invalidateQueries({ queryKey: voterCheckKey(id) })
    },
    verifyReceipt: (on) => dispatch({ type: 'verifyReceipt', on }),
    checkReceipt: () => {
      dispatch({ type: 'checkReceipt' })
      // A connected voter whose vote could not be confirmed as it closed asks the chain again (gate-2 N2).
      if (connected) void queryClient.invalidateQueries({ queryKey: voterCheckKey(id) })
    },
    leaveReceipt: () => dispatch({ type: 'leaveReceipt' }),
  }

  return <VoterFlowContext.Provider value={flow}>{children}</VoterFlowContext.Provider>
}
