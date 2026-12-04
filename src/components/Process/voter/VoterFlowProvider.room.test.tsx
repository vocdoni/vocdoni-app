import { act, render, waitFor } from '@testing-library/react'
import { AllProviders } from '~src/test-utils'
import { useVoterFlow, type VoterFlow } from './flow-context'
import { VoterFlowProvider, VoterServerNow } from './VoterFlowProvider'

// A question-by-question vote: question 1 closed and voted, 2 open, 3 to open. The stubbed SDK state is fixed, so
// these tests read the facts and what `castQuestion` hands to `vote()`; the transitions run on the real SDK
// (VoterPage.room.test.tsx).
const sdk = vi.hoisted(() => ({
  vote: vi.fn(async (_values: Record<string, unknown>): Promise<string | false> => 'vote-2'),
  voteStatus: {} as Record<string, string>,
  pendingVotes: {} as Record<string, true>,
  errors: {} as Record<string, unknown>,
  // What the membership check answers: the questions on chain for this voter, and the ones they may not vote.
  checkVoted: ['q1'] as string[],
  notEligible: [] as string[],
  // Questions the check alone says this voter may not vote: the SDK's status is not 'ineligible' for them.
  checkOnlyIneligible: [] as string[],
  // Metadata of question 2 (its creator's result setting), for a test that closes it.
  q2Metadata: undefined as Record<string, unknown> | undefined,
  // The answers the SDK left out of the last cast (`droppedQuestions`).
  dropped: [] as { questionId: string; reason?: string }[],
  // Holds the membership check until released, to let a sign-out overtake a re-check.
  holdCheck: undefined as Promise<void> | undefined,
  checkCalls: 0,
  clearErrors: vi.fn(),
  // Votes counted on question 3: a paused question is held by the pause only with votes (`pausedHoldIds`).
  q3Votes: 0,
  // The process read: each question's stored status, and the scheduled end.
  statuses: ['RESULTS', 'ONGOING', 'PAUSED'] as string[],
  // Question by question only when PAUSED: any other value reads the process as an all-at-once vote (no room).
  // As the API sends it: 'PAUSED' for a vote created question by question, else nothing.
  initialStatus: 'PAUSED' as string | undefined,
  // The process status the SDK computes (`useElection().status`).
  status: 'ONGOING',
  // The creator's layout choice, on every question's metadata (`voterLayout`); unset for a vote that predates it.
  voterLayout: undefined as 'together' | undefined,
  // Which questions its voters see (`voterQuestions`); unset for a vote that predates it.
  voterQuestions: undefined as 'all' | 'open' | undefined,
  endDate: '2099-12-01T19:00:00.000Z',
  // The form's watcher `useOwnedAnswers` subscribes: calling it is how the flow hears a choice.
  watch: undefined as undefined | ((values: Record<string, unknown>, info: { name?: string }) => void),
}))
vi.mock('@vocdoni/react-components', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vocdoni/react-components')>()
  const question = (
    n: number,
    status: string,
    endedAt?: string,
    voteCount = 0,
    metadata?: Record<string, unknown>
  ) => ({
    id: `q${n}`,
    title: { default: `Question ${n}` },
    description: { default: '' },
    choices: [
      { title: { default: 'Yes' }, value: 0 },
      { title: { default: 'No' }, value: 1 },
    ],
    type: 'singlechoice',
    // What the ballot helpers infer a single choice from (as VoterPage.test.tsx's `single`).
    typeSetup: { maxChoices: 1, minChoices: 1, uniqueChoices: false },
    ballotProtocol: {
      maxCount: 1,
      maxValue: 1,
      maxVoteOverwrites: 0,
      costExponent: 1,
      uniqueValues: false,
      maxTotalCost: 0,
      costFromWeight: false,
    },
    status,
    endedAt,
    results: { voteCount, maxVoters: 10 },
    metadata,
  })
  // One object per read, so a test that changes the read gives the provider a new process, as a poll would.
  let cached: { key: string; value: unknown } | undefined
  const electionOf = () => {
    const key = `${sdk.q3Votes}|${sdk.statuses.join(',')}|${sdk.endDate}|${sdk.initialStatus}|${sdk.voterLayout}|${sdk.voterQuestions}`
    if (cached?.key === key) return cached.value as ReturnType<typeof build>
    const value = build()
    cached = { key, value }
    return value
  }
  const ended = (status: string, at: string) => (['RESULTS', 'ENDED'].includes(status) ? at : undefined)
  const withLayout = (metadata?: Record<string, unknown>) =>
    sdk.voterLayout || sdk.voterQuestions
      ? {
          ...metadata,
          ...(sdk.voterLayout ? { voterLayout: sdk.voterLayout } : {}),
          ...(sdk.voterQuestions ? { voterQuestions: sdk.voterQuestions } : {}),
        }
      : metadata
  const build = () => ({
    id: 'p1',
    initialStatus: sdk.initialStatus,
    published: true,
    title: { default: 'Assemblea' },
    description: { default: '' },
    startDate: '2026-01-01T00:00:00.000Z',
    endDate: sdk.endDate,
    census: { authFields: ['memberNumber'], twoFaFields: [], weighted: false, anonymous: false },
    questions: [
      question(
        1,
        sdk.statuses[0],
        ended(sdk.statuses[0], '2026-06-15T09:41:00.000Z'),
        6,
        withLayout({
          voterResults: 'perQuestion',
        })
      ),
      question(2, sdk.statuses[1], ended(sdk.statuses[1], '2026-06-15T10:41:00.000Z'), 3, withLayout(sdk.q2Metadata)),
      question(3, sdk.statuses[2], ended(sdk.statuses[2], '2026-06-15T11:41:00.000Z'), sdk.q3Votes, withLayout()),
    ],
  })
  const fmethods = {
    watch: (callback: (values: Record<string, unknown>, info: { name?: string }) => void) => {
      sdk.watch = callback
      return { unsubscribe: () => undefined }
    },
    setValue: () => undefined,
    reset: () => undefined,
    clearErrors: sdk.clearErrors,
    trigger: async () => true,
    get formState() {
      return { errors: sdk.errors }
    },
  }
  // The SDK marks a question this voter may not vote 'ineligible' on connect (`sdk.notEligible`).
  let statusCache: { key: string; value: Record<string, string> } | undefined
  const voteStatusOf = () => {
    const key = JSON.stringify([sdk.notEligible, sdk.voteStatus])
    if (statusCache?.key !== key) {
      const ineligible = Object.fromEntries(sdk.notEligible.map((questionId) => [questionId, 'ineligible']))
      statusCache = { key, value: { ...ineligible, ...sdk.voteStatus } }
    }
    return statusCache.value
  }
  const ids = ['q1', 'q2', 'q3']
  const check = async () => {
    sdk.checkCalls += 1
    if (sdk.holdCheck) await sdk.holdCheck
    return {
      belongsToProcess: true,
      questions: ids.map((questionId) => ({
        questionId,
        canVote: !sdk.notEligible.includes(questionId) && !sdk.checkOnlyIneligible.includes(questionId),
        hasVoted: sdk.checkVoted.includes(questionId),
        hasSigned: sdk.checkVoted.includes(questionId),
      })),
    }
  }
  const state = {
    get election() {
      return electionOf()
    },
    get status() {
      return sdk.status
    },
    connected: true,
    authToken: 'tok',
    check,
    clearVoter: () => undefined,
    voting: false,
    get voteStatus() {
      return voteStatusOf()
    },
    get pendingVotes() {
      return sdk.pendingVotes
    },
    get droppedQuestions() {
      return sdk.dropped
    },
    get voterQuestions() {
      return ids.map((questionId) => ({ questionId, hasVoted: sdk.checkVoted.includes(questionId) }))
    },
    hasVoted: false,
    isAbleToVote: true,
    get voteIds() {
      return sdk.checkVoted.includes('q1') ? { q1: 'vote-1' } : {}
    },
    weight: null,
  }
  const form = { fmethods, vote: (values: Record<string, unknown>) => sdk.vote(values) }
  return { ...actual, useElection: () => state, useQuestionsForm: () => form }
})
vi.mock('~components/Process/voter/csp/CspStepsProvider', () => ({
  useCspAuthContext: () => ({ currentStep: 0, resetFlow: () => undefined }),
}))

const probe: { current?: VoterFlow } = {}
const Probe = () => {
  probe.current = useVoterFlow()
  return null
}
const tree = (serverNow?: number) => (
  <AllProviders>
    <VoterServerNow.Provider value={serverNow}>
      <VoterFlowProvider brand={{ branded: false, name: 'Ateneu' }}>
        <Probe />
      </VoterFlowProvider>
    </VoterServerNow.Provider>
  </AllProviders>
)
const renderFlow = async (serverNow?: number) => {
  const view = render(tree(serverNow))
  await waitFor(() => expect(probe.current?.facts.membership).toBe('ok'))
  return { ...view, reread: () => view.rerender(tree(serverNow)) }
}

beforeEach(() => {
  sdk.vote.mockClear()
  sdk.voteStatus = {}
  sdk.pendingVotes = {}
  sdk.errors = {}
  sdk.checkVoted = ['q1']
  sdk.notEligible = []
  sdk.checkOnlyIneligible = []
  sdk.q2Metadata = undefined
  sdk.dropped = []
  sdk.holdCheck = undefined
  sdk.checkCalls = 0
  sdk.clearErrors.mockClear()
  sdk.q3Votes = 0
  sdk.voterLayout = undefined
  sdk.voterQuestions = undefined
  vi.restoreAllMocks()
  sdk.statuses = ['RESULTS', 'ONGOING', 'PAUSED']
  sdk.initialStatus = 'PAUSED'
  sdk.status = 'ONGOING'
  sdk.endDate = '2099-12-01T19:00:00.000Z'
})

// Answers the open question 2 and makes its cast fail, the way a refusal after the close does.
const castOpenQuestionForLateness = async () => {
  act(() => sdk.watch?.({ '1': '1' }, { name: '1' }))
  sdk.pendingVotes = { q2: true }
  sdk.voteStatus = { q2: 'failed' }
  sdk.vote.mockResolvedValueOnce(false)
  sdk.errors = { root: { vote: { message: 'errors.vote_failed' } } }
  await act(async () => {
    await probe.current?.castQuestion(1)
  })
}

describe('VoterFlowProvider, question by question', () => {
  it('reads each question into the room: state, cast and whether its result shows', async () => {
    await renderFlow()
    expect(probe.current?.facts.room).toEqual({
      voteState: 'live',
      questions: [
        {
          id: 'q1',
          state: 'closed',
          cast: 'recorded',
          endedAt: Date.parse('2026-06-15T09:41:00.000Z'),
          showsResult: true,
        },
        { id: 'q2', state: 'open', cast: 'none', endedAt: null, showsResult: false },
        { id: 'q3', state: 'toOpen', cast: 'none', endedAt: null, showsResult: false },
      ],
    })
    expect(probe.current?.screen).toEqual({ kind: 'roomQuestion', index: 1, paused: false })
  })

  it('lists the answers the SDK left out of the last cast by question index, with its reason', async () => {
    const { reread } = await renderFlow()
    expect(probe.current?.dropped).toEqual([])
    sdk.dropped = [{ questionId: 'q3', reason: 'closed' }]
    reread()
    expect(probe.current?.dropped).toEqual([{ index: 2, reason: 'closed' }])
    expect(probe.current?.state.dropped).toEqual([{ questionId: 'q3', reason: 'closed' }])
  })

  // A cast that fails and drops an answer: the frame names the dropped answer, unless the SDK's sentence already does.
  it('names the answer a failed cast dropped on the question frame, not when the SDK sentence names it', async () => {
    await renderFlow()
    act(() => sdk.watch?.({ '1': '1' }, { name: '1' }))
    sdk.dropped = [{ questionId: 'q2', reason: 'paused' }]
    sdk.vote.mockResolvedValueOnce(false)
    sdk.errors = { root: { vote: { message: 'errors.vote_failed' } } }
    await act(async () => {
      await probe.current?.castQuestion(1)
    })
    expect(probe.current?.screen).toEqual({ kind: 'roomQuestion', index: 1, paused: false })
    expect(probe.current?.dropped).toEqual([{ index: 1, reason: 'paused' }])
    sdk.vote.mockResolvedValueOnce(false)
    sdk.errors = { root: { vote: { message: 'errors.vote_closed_question' } } }
    await act(async () => {
      await probe.current?.castQuestion(1)
    })
    expect(probe.current?.dropped).toEqual([])
  })

  it('a vote that started paused hides its results while every question is open (R11)', async () => {
    sdk.statuses = ['ONGOING', 'ONGOING', 'ONGOING']
    await renderFlow()
    expect(probe.current?.facts.room).toBeNull()
    act(() => probe.current?.showResults(true))
    expect(probe.current?.screen).toEqual({ kind: 'results', state: 'hidden' })
  })

  it('parks, skips and resumes the open question', async () => {
    await renderFlow()
    act(() => probe.current?.park(1))
    expect(probe.current?.screen).toEqual({ kind: 'roomOpen', index: 1 })
    act(() => probe.current?.resume(1))
    expect(probe.current?.screen.kind).toBe('roomQuestion')
    act(() => probe.current?.skip(1))
    expect(probe.current?.screen).toEqual({ kind: 'roomSkipped', index: 1 })
    expect(sdk.vote).not.toHaveBeenCalled()
  })

  it('skips and parks the whole open set: nothing is cast for any of its questions', async () => {
    sdk.statuses = ['RESULTS', 'ONGOING', 'ONGOING']
    await renderFlow()
    act(() => probe.current?.park(1))
    expect(probe.current?.screen).toEqual({ kind: 'roomOpen', index: 1 })
    act(() => probe.current?.resume(1))
    act(() => probe.current?.skip(1))
    expect(probe.current?.screen).toEqual({ kind: 'roomSkipped', index: 1 })
    expect(probe.current?.state.skipped).toEqual(['q2', 'q3'])
    expect(sdk.vote).not.toHaveBeenCalled()
  })

  it('an all-open vote where no question is for this voter is not the room: not eligible', async () => {
    sdk.statuses = ['ONGOING', 'ONGOING', 'ONGOING']
    sdk.notEligible = ['q1', 'q2', 'q3']
    await renderFlow()
    expect(probe.current?.facts.room).toBeNull()
    expect(probe.current?.screen.kind).not.toMatch(/^room/)
  })

  it('keeps a parked set parked when the vote is paused: the held question does not show its ballot', async () => {
    sdk.statuses = ['RESULTS', 'ONGOING', 'ONGOING']
    const { reread } = await renderFlow()
    act(() => probe.current?.park(1))
    expect(probe.current?.state.parked).toBe('q2,q3')
    sdk.statuses = ['RESULTS', 'PAUSED', 'PAUSED']
    reread()
    await waitFor(() => expect(probe.current?.facts.room?.voteState).toBe('paused'))
    expect(probe.current?.screen).toEqual({ kind: 'paused' })
  })

  it('parks and skips the held set of a whole-vote pause, not its first question alone', async () => {
    sdk.statuses = ['RESULTS', 'ONGOING', 'ONGOING']
    const { reread } = await renderFlow()
    sdk.statuses = ['RESULTS', 'PAUSED', 'PAUSED']
    sdk.q3Votes = 2
    reread()
    await waitFor(() => expect(probe.current?.facts.room?.voteState).toBe('paused'))
    expect(probe.current?.screen).toMatchObject({ kind: 'question', paused: true, set: true })
    act(() => probe.current?.park(1))
    expect(probe.current?.state.parked).toBe('q2,q3')
    act(() => probe.current?.skip(1))
    expect(probe.current?.state.skipped).toEqual(['q2', 'q3'])
  })

  it('forgets the frame parked on a question once a later one opens, so it shows its ballot when it opens again', async () => {
    const { reread } = await renderFlow()
    act(() => probe.current?.park(1))
    expect(probe.current?.screen).toEqual({ kind: 'roomOpen', index: 1 })
    sdk.statuses = ['RESULTS', 'RESULTS', 'ONGOING']
    reread()
    await waitFor(() => expect(probe.current?.screen).toEqual({ kind: 'roomQuestion', index: 2, paused: false }))
    expect(probe.current?.state.parked).toBeNull()
    // Question 2 opens again (a later status read): its ballot, not the frame parked before.
    sdk.statuses = ['RESULTS', 'ONGOING', 'PAUSED']
    reread()
    await waitFor(() => expect(probe.current?.screen).toEqual({ kind: 'roomQuestion', index: 1, paused: false }))
  })

  it('casts the open question with its answer alone (SDK #118 signs the open ones only)', async () => {
    await renderFlow()
    act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
    await act(async () => {
      await probe.current?.castQuestion(1)
    })
    expect(sdk.vote).toHaveBeenCalledTimes(1)
    expect(sdk.vote.mock.calls[0][0]).toEqual({ '1': '0' })
    expect(probe.current?.state).toMatchObject({ castQuestionId: 'q2', castError: null, castDone: false })
  })

  it('casts nothing for an unanswered question, nor twice at once', async () => {
    await renderFlow()
    await act(async () => {
      await probe.current?.castQuestion(1)
    })
    expect(sdk.vote).not.toHaveBeenCalled()
  })

  it('a stale form is not a failed cast: its sentence sits on the first question still to vote (SDK 4.3)', async () => {
    await renderFlow()
    act(() => sdk.watch?.({ '1': '1' }, { name: '1' }))
    sdk.vote.mockResolvedValueOnce(false)
    sdk.errors = { root: { vote: { message: 'errors.vote_eligibility_changed' } } }
    await act(async () => {
      await probe.current?.castQuestion(1)
    })
    expect(probe.current?.state).toMatchObject({
      castError: 'errors.vote_eligibility_changed',
      castQuestionId: 'q2',
      castUnconfirmed: false,
      castFailedAt: null,
    })
  })

  it('a stale form sits on the open question being cast, not on a closed one left unvoted (SDK 4.3)', async () => {
    // Question 1 closed and never cast, question 2 open: the first question still to vote is 2, not 1.
    sdk.checkVoted = []
    await renderFlow()
    act(() => sdk.watch?.({ '1': '1' }, { name: '1' }))
    sdk.vote.mockResolvedValueOnce(false)
    sdk.errors = { root: { vote: { message: 'errors.vote_eligibility_changed' } } }
    await act(async () => {
      await probe.current?.castQuestion(1)
    })
    expect(probe.current?.state).toMatchObject({ castError: 'errors.vote_eligibility_changed', castQuestionId: 'q2' })
  })

  it('no question left to this voter: no failed sentence, and the check is read again (SDK 4.3)', async () => {
    await renderFlow()
    act(() => sdk.watch?.({ '1': '1' }, { name: '1' }))
    const before = sdk.checkCalls
    sdk.notEligible = ['q2']
    sdk.vote.mockResolvedValueOnce(false)
    sdk.errors = { root: { vote: { message: 'errors.vote_ineligible_question' } } }
    await act(async () => {
      await probe.current?.castQuestion(1)
    })
    expect(probe.current?.state.castError).toBeNull()
    expect(sdk.checkCalls).toBeGreaterThan(before)
    // The lone question is gone from the room: the last closed question is what the voter sees.
    await waitFor(() => expect(probe.current?.screen).toEqual({ kind: 'roomClosedVoted', index: 0 }))
  })

  it('a voter the check leaves out of every question is not settled, and not eligible to vote (SDK 4.3)', async () => {
    sdk.checkVoted = []
    sdk.notEligible = ['q1', 'q2', 'q3']
    sdk.voteStatus = { q1: 'ineligible', q2: 'ineligible', q3: 'ineligible' }
    await renderFlow()
    await waitFor(() => expect(probe.current?.screen).toEqual({ kind: 'notEligible' }))
    expect(probe.current?.facts.everyQuestionSettled).toBe(false)
  })

  it('keeps the questions the voter was seen ineligible for once the check stops saying so (SDK 4.3)', async () => {
    sdk.notEligible = ['q2']
    await renderFlow()
    await waitFor(() => expect(probe.current?.state.ineligible).toEqual(['q2']))
    sdk.notEligible = []
    await act(async () => {
      probe.current?.recheck()
    })
    await waitFor(() => expect(probe.current?.facts.room?.questions[1].eligible).not.toBe(false))
    expect(probe.current?.state.ineligible).toEqual(['q2'])
  })

  it('keeps a failed cast on that question, with the SDK sentence', async () => {
    await renderFlow()
    act(() => sdk.watch?.({ '1': '1' }, { name: '1' }))
    sdk.vote.mockResolvedValueOnce(false)
    sdk.errors = { root: { vote: { message: 'errors.vote_no_open_question' } } }
    await act(async () => {
      await probe.current?.castQuestion(1)
    })
    expect(probe.current?.state).toMatchObject({ castError: 'errors.vote_no_open_question', castQuestionId: 'q2' })
  })

  it("keeps the SDK's sentence when the process is read again while the re-check runs (defect 3)", async () => {
    await renderFlow()
    act(() => sdk.watch?.({ '1': '1' }, { name: '1' }))
    sdk.vote.mockResolvedValueOnce(false)
    sdk.errors = { root: { vote: { message: 'errors.vote_no_open_question' } } }
    let release = () => {}
    sdk.holdCheck = new Promise<void>((resolve) => {
      release = resolve
    })
    const before = sdk.checkCalls
    let pending: Promise<void> | undefined
    act(() => {
      pending = probe.current?.castQuestion(1)
    })
    await waitFor(() => expect(sdk.checkCalls).toBeGreaterThan(before))
    // The form resets when the process read changes: its errors are cleared while the re-check is held.
    sdk.errors = {}
    await act(async () => {
      release()
      await pending
    })
    expect(probe.current?.state).toMatchObject({ castError: 'errors.vote_no_open_question', castQuestionId: 'q2' })
  })

  // The refusal is dated on the device clock while it is trusted, so a device a few seconds behind still reads late.
  it('reads a late cast from a trusted device clock a few seconds behind the server (gate-3 F2)', async () => {
    const endedAt = Date.parse('2026-06-15T10:41:00.000Z')
    sdk.statuses = ['RESULTS', 'RESULTS', 'PAUSED']
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(endedAt - 2_000)
    try {
      await renderFlow(endedAt + 2_000)
      await castOpenQuestionForLateness()
      expect(probe.current?.facts.room?.questions[1].cast).toBe('late')
    } finally {
      vi.useRealTimers()
    }
  })

  // A device clock off by more than the tolerance is not trusted: its refusal is dated on the server's timeline.
  it('dates the refusal on the server timeline when the device clock is untrusted (gate-3 F2)', async () => {
    const endedAt = Date.parse('2026-06-15T10:41:00.000Z')
    sdk.statuses = ['RESULTS', 'RESULTS', 'PAUSED']
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(endedAt - 10 * 60_000)
    try {
      await renderFlow(endedAt + 2_000)
      await castOpenQuestionForLateness()
      expect(probe.current?.facts.room?.questions[1].cast).toBe('late')
    } finally {
      vi.useRealTimers()
    }
  })

  // The late reading outlives the refusal's error: answering the next question clears the error, not the late close.
  it('keeps a late cast late once the voter answers the next question (gate-3 F2)', async () => {
    const endedAt = Date.parse('2026-06-15T10:41:00.000Z')
    sdk.statuses = ['RESULTS', 'RESULTS', 'PAUSED']
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(endedAt - 2_000)
    try {
      await renderFlow(endedAt + 2_000)
      await castOpenQuestionForLateness()
      expect(probe.current?.facts.room?.questions[1].cast).toBe('late')
      act(() => sdk.watch?.({ '1': '1', '2': '0' }, { name: '2' }))
      expect(probe.current?.state.castError).toBeNull()
      expect(probe.current?.facts.room?.questions[1].cast).toBe('late')
      expect(probe.current?.screen).toEqual({ kind: 'roomMissed', index: 1, record: 'late' })
    } finally {
      vi.useRealTimers()
    }
  })

  // An earlier cast of this device whose outcome was unknown may have landed: the re-check finding it is this device's
  // vote, not one cast from another device.
  it("settles an earlier unknown-outcome cast as this device's vote when a retry is refused (gate-3 F4)", async () => {
    await renderFlow()
    act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
    sdk.vote.mockResolvedValueOnce(false)
    sdk.errors = { root: { vote: { message: 'errors.vote_unconfirmed' } } }
    sdk.pendingVotes = { q2: true }
    sdk.voteStatus = { q2: 'failed' }
    await act(async () => {
      await probe.current?.castQuestion(1)
    })
    expect(probe.current?.state.uncertain).toEqual(['q2'])
    // The earlier cast landed, and the retry is refused.
    sdk.checkVoted = ['q1', 'q2']
    sdk.vote.mockResolvedValueOnce(false)
    sdk.errors = { root: { vote: { message: 'errors.vote_failed' } } }
    await act(async () => {
      await probe.current?.castQuestion(1)
    })
    expect(probe.current?.state).toMatchObject({ votedElsewhere: [], uncertain: [] })
    await waitFor(() => expect(probe.current?.facts.room?.questions[1].cast).toBe('recorded'))
  })

  // A sign-out while the re-check runs ends that cast: the voter who signed in next must not inherit its finding.
  it('drops the re-check of a cast a sign-out overtook (gate-3 F6)', async () => {
    await renderFlow()
    act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
    sdk.vote.mockResolvedValueOnce(false)
    sdk.errors = { root: { vote: { message: 'errors.vote_failed' } } }
    sdk.checkVoted = ['q1', 'q2']
    let release = () => {}
    sdk.holdCheck = new Promise<void>((resolve) => {
      release = resolve
    })
    act(() => {
      void probe.current?.castQuestion(1)
    })
    await waitFor(() => expect(sdk.checkCalls).toBeGreaterThan(1))
    act(() => probe.current?.signOut())
    await act(async () => {
      release()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(probe.current?.state.votedElsewhere).toEqual([])
  })

  it('says a confirmed question is on chain with the flow notice, whatever the SDK helper answers (#118)', async () => {
    sdk.voteStatus = { q2: 'confirmed' }
    await renderFlow()
    expect(probe.current?.lockedNotice('q2')).toBe('vote.disabled.voted')
    expect(probe.current?.lockedNotice('q1')).toBe('vote.disabled.voted')
    expect(probe.current?.lockedNotice('q3')).toBeUndefined()
  })

  it('a cast of unknown outcome is never "No l\'has votada" once its question closes (gate-3 F3)', async () => {
    const { reread } = await renderFlow()
    act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
    sdk.vote.mockResolvedValueOnce(false)
    sdk.errors = { root: { vote: { message: 'errors.vote_unconfirmed' } } }
    sdk.pendingVotes = { q2: true }
    sdk.voteStatus = { q2: 'failed' }
    await act(async () => {
      await probe.current?.castQuestion(1)
    })
    expect(probe.current?.state).toMatchObject({ castUnconfirmed: true, uncertain: ['q2'] })
    // The voter goes on typing (the flag the all-at-once flow reads is cleared), and the question closes.
    act(() => sdk.watch?.({ '1': '1' }, { name: '1' }))
    sdk.statuses = ['RESULTS', 'RESULTS', 'PAUSED']
    reread()
    await waitFor(() => expect(probe.current?.screen).toEqual({ kind: 'roomMissed', index: 1, record: 'unknown' }))
  })

  it('keeps the room open on a device clock past the end until the polled statuses close it (gate-3 F4)', async () => {
    // The server rendered the page an hour ago; the vote ends half an hour after that; the device reads now.
    const serverNow = Date.now() - 60 * 60_000
    sdk.endDate = new Date(serverNow + 30 * 60_000).toISOString()
    const { reread } = await renderFlow(serverNow)
    expect(probe.current?.facts.room?.voteState).toBe('live')
    expect(probe.current?.screen).toEqual({ kind: 'roomQuestion', index: 1, paused: false })
    sdk.statuses = ['RESULTS', 'RESULTS', 'RESULTS']
    reread()
    await waitFor(() => expect(probe.current?.facts.room?.voteState).toBe('closed'))
  })

  it('a trusted clock past the end closes the room, as before', async () => {
    sdk.endDate = new Date(Date.now() - 60_000).toISOString()
    await renderFlow(Date.now())
    expect(probe.current?.facts.room?.voteState).toBe('closed')
  })

  it('casts the open set together once every question of it is answered (SDK signs them all)', async () => {
    sdk.statuses = ['RESULTS', 'ONGOING', 'ONGOING']
    await renderFlow()
    expect(probe.current?.screen).toEqual({ kind: 'question', index: 1, paused: false, set: true })
    act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
    await act(async () => {
      await probe.current?.castQuestion(1)
    })
    // Question 3 is still to answer: nothing is sent yet.
    expect(sdk.vote).not.toHaveBeenCalled()
    act(() => sdk.watch?.({ '2': '1' }, { name: '2' }))
    await act(async () => {
      await probe.current?.castQuestion(2)
    })
    expect(sdk.vote).toHaveBeenCalledTimes(1)
    expect(sdk.vote.mock.calls[0][0]).toEqual({ '1': '0', '2': '1' })
  })

  // No room reads the question (an all-at-once process): the refusal blames the room, never this voter's eligibility.
  it('says the question is not loaded, not that the voter is not eligible, when no room reads it', async () => {
    sdk.initialStatus = 'ONGOING'
    // Every question open: no room, so no open set reads it.
    sdk.statuses = ['ONGOING', 'ONGOING', 'ONGOING']
    await renderFlow()
    act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
    await act(async () => {
      await probe.current?.castQuestion(1)
    })
    expect(sdk.vote).not.toHaveBeenCalled()
    expect(probe.current?.state).toMatchObject({ castQuestionId: 'q2', castError: 'errors.vote_failed_unknown' })
  })

  it('casts nothing for an open question the check leaves this voter out of (gate-3 F10)', async () => {
    sdk.notEligible = ['q2']
    await renderFlow()
    await waitFor(() => expect(probe.current?.screen).toEqual({ kind: 'roomClosedVoted', index: 0 }))
    act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
    await act(async () => {
      await probe.current?.castQuestion(1)
    })
    expect(sdk.vote).not.toHaveBeenCalled()
  })

  // A refused cast sends nothing, and it is never silent: the question says why, as a failed cast does.
  it('says why an unanswered question is not cast, without sending it (no silent no-op)', async () => {
    await renderFlow()
    await act(async () => {
      await probe.current?.castQuestion(1)
    })
    expect(sdk.vote).not.toHaveBeenCalled()
    expect(probe.current?.state).toMatchObject({ castQuestionId: 'q2', castError: 'validation.required' })
  })

  it('says why a question the check leaves this voter out of is not cast (no silent no-op)', async () => {
    sdk.notEligible = ['q2']
    await renderFlow()
    act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
    await act(async () => {
      await probe.current?.castQuestion(1)
    })
    expect(sdk.vote).not.toHaveBeenCalled()
    expect(probe.current?.state).toMatchObject({ castQuestionId: 'q2', castError: 'errors.vote_failed_unknown' })
  })

  // A refused cast of a partly answered set names the first question still unanswered, and sends nothing.
  it('casts nothing until every question of the open set is answered, and says which one is missing', async () => {
    sdk.statuses = ['RESULTS', 'ONGOING', 'ONGOING']
    await renderFlow()
    act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
    await act(async () => {
      await probe.current?.castQuestion(1)
    })
    expect(sdk.vote).not.toHaveBeenCalled()
    expect(probe.current?.state).toMatchObject({ castError: 'validation.required', castQuestionId: 'q3' })
  })

  // An open set of two is one form: question, question, review, then one cast of both answers (SDK #118 signs both).
  it('answers an open set of two as one form and casts it once from review', async () => {
    sdk.statuses = ['RESULTS', 'ONGOING', 'ONGOING']
    await renderFlow()
    expect(probe.current?.screen).toEqual({ kind: 'question', index: 1, paused: false, set: true })
    act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
    await waitFor(() => expect(probe.current?.screen).toEqual({ kind: 'question', index: 2, paused: false, set: true }))
    act(() => sdk.watch?.({ '2': '1' }, { name: '2' }))
    await waitFor(() => expect(probe.current?.screen).toEqual({ kind: 'review', paused: false, set: true, index: 2 }))
    expect(probe.current?.form).toEqual([1, 2])
    expect(sdk.vote).not.toHaveBeenCalled()
    await act(async () => {
      await probe.current?.cast()
    })
    expect(sdk.vote).toHaveBeenCalledTimes(1)
    expect(sdk.vote.mock.calls[0][0]).toEqual({ '1': '0', '2': '1' })
  })

  // The room leaves out a question this voter may not vote, so the cast carries the set's answers only.
  it('sends vote() only the eligible open question, never one this voter may not vote (SDK 4.3)', async () => {
    sdk.statuses = ['RESULTS', 'ONGOING', 'ONGOING']
    sdk.notEligible = ['q3']
    await renderFlow()
    expect(probe.current?.screen).toEqual({ kind: 'roomQuestion', index: 1, paused: false })
    act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
    await act(async () => {
      await probe.current?.castQuestion(1)
    })
    expect(sdk.vote).toHaveBeenCalledTimes(1)
    expect(Object.keys(sdk.vote.mock.calls[0][0])).toEqual(['1'])
    expect(sdk.clearErrors).toHaveBeenCalledWith('root')
  })

  // The check alone calls the question ineligible (the SDK's status is not 'ineligible'): the answer is still sent,
  // and no placeholder stands in for it. The SDK's refusal is a stale form, shown on that question.
  it('sends an open question only the check calls ineligible, as answered, and a stale refusal lands on it', async () => {
    sdk.checkOnlyIneligible = ['q2']
    await renderFlow()
    expect(probe.current?.facts.room?.questions[1].state).toBe('open')
    expect(probe.current?.facts.room?.questions[1].eligible).toBeUndefined()
    act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
    sdk.vote.mockResolvedValueOnce(false)
    sdk.errors = { root: { vote: { message: 'errors.vote_eligibility_changed' } } }
    await act(async () => {
      await probe.current?.castQuestion(1)
    })
    expect(sdk.vote).toHaveBeenCalledTimes(1)
    expect(sdk.vote.mock.calls[0][0]).toEqual({ '1': '0' })
    expect(probe.current?.state).toMatchObject({ castError: 'errors.vote_eligibility_changed', castQuestionId: 'q2' })
  })

  // The session saw the question ineligible, then the vote ended and the check stopped saying so: a question on chain
  // still shows its closed frame, and a question not on chain stays hidden (the session's sighting).
  it('keeps a question the check called ineligible in the room once voted, and shows its closed frame', async () => {
    sdk.checkOnlyIneligible = ['q2']
    sdk.q2Metadata = { voterResults: 'perQuestion' }
    sdk.vote.mockImplementationOnce(async () => {
      sdk.checkVoted.push('q2')
      return 'vote-2'
    })
    const { reread } = await renderFlow()
    act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
    await act(async () => {
      await probe.current?.castQuestion(1)
    })
    expect(probe.current?.facts.room?.questions[1]).toMatchObject({ cast: 'recorded' })
    expect(probe.current?.facts.room?.questions[1].eligible).toBeUndefined()
    sdk.statuses = ['RESULTS', 'RESULTS', 'PAUSED']
    reread()
    await waitFor(() => expect(probe.current?.screen).toEqual({ kind: 'roomClosedVoted', index: 1 }))
    expect(probe.current?.facts.room?.questions[1].eligible).toBeUndefined()
  })

  // A set of an eligible question and one only the check calls ineligible: the SDK signs both, so both answers are sent.
  it('casts a set with a question only the check calls ineligible as open: both answers go to vote()', async () => {
    sdk.statuses = ['RESULTS', 'ONGOING', 'ONGOING']
    sdk.checkOnlyIneligible = ['q3']
    await renderFlow()
    expect(probe.current?.facts.room?.questions[2].eligible).toBeUndefined()
    act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
    act(() => sdk.watch?.({ '2': '1' }, { name: '2' }))
    await act(async () => {
      await probe.current?.castQuestion(1)
    })
    expect(sdk.vote).toHaveBeenCalledTimes(1)
    expect(sdk.vote.mock.calls[0][0]).toEqual({ '1': '0', '2': '1' })
  })

  // A refused cast is a failure: it is never completed by the check, and the check is read again.
  it('a failed cast of an open set is a failure, not a completed one, and the check is read again', async () => {
    sdk.statuses = ['RESULTS', 'ONGOING', 'ONGOING']
    await renderFlow()
    act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
    act(() => sdk.watch?.({ '2': '1' }, { name: '2' }))
    const before = sdk.checkCalls
    sdk.vote.mockResolvedValueOnce(false)
    sdk.errors = { root: { vote: { message: 'errors.vote_failed' } } }
    await act(async () => {
      await probe.current?.castQuestion(2)
    })
    expect(probe.current?.state).toMatchObject({
      castError: 'errors.vote_failed',
      castDone: false,
      castQuestionId: 'q2',
    })
    expect(sdk.checkCalls).toBeGreaterThan(before)
  })

  // The stale form's refusal sits on the first open question still to vote, not on the one that was pressed.
  it('eligibility changed lands on the first open question still to vote, not the pressed one (SDK 4.3)', async () => {
    sdk.statuses = ['RESULTS', 'ONGOING', 'ONGOING']
    await renderFlow()
    act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
    act(() => sdk.watch?.({ '2': '1' }, { name: '2' }))
    sdk.vote.mockResolvedValueOnce(false)
    sdk.errors = { root: { vote: { message: 'errors.vote_eligibility_changed' } } }
    await act(async () => {
      await probe.current?.castQuestion(2)
    })
    expect(probe.current?.state).toMatchObject({ castError: 'errors.vote_eligibility_changed', castQuestionId: 'q2' })
  })

  // All paused, then all opened: nothing is left to open one by one, so the classic single form (welcome first).
  it('all questions paused, then all opened at once: the classic single form, not the room', async () => {
    sdk.initialStatus = 'PAUSED'
    sdk.statuses = ['PAUSED', 'PAUSED', 'PAUSED']
    const { reread } = await renderFlow()
    expect(probe.current?.facts.room).not.toBeNull()
    sdk.statuses = ['ONGOING', 'ONGOING', 'ONGOING']
    reread()
    await waitFor(() => expect(probe.current?.facts.room).toBeNull())
    expect(probe.current?.screen).toEqual({ kind: 'welcome' })
  })

  describe('an open set cast, every question of it (SDK signs the set in one batch)', () => {
    const answerBoth = () => {
      act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
      act(() => sdk.watch?.({ '2': '1' }, { name: '2' }))
    }
    const setOpen = () => {
      sdk.statuses = ['RESULTS', 'ONGOING', 'ONGOING']
      sdk.pendingVotes = { q2: true, q3: true }
      sdk.voteStatus = { q2: 'failed', q3: 'failed' }
    }

    it('a set refused after it closed: every member reads late, not only the first', async () => {
      const endedAt = Date.parse('2026-06-15T11:41:00.000Z')
      setOpen()
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(endedAt - 2_000)
      try {
        const { reread } = await renderFlow(endedAt - 2_000)
        answerBoth()
        sdk.vote.mockResolvedValueOnce(false)
        await act(async () => {
          await probe.current?.cast()
        })
        sdk.statuses = ['RESULTS', 'RESULTS', 'RESULTS']
        vi.setSystemTime(endedAt + 2_000)
        reread()
        await waitFor(() => expect(probe.current?.facts.room?.questions[1].cast).toBe('late'))
        expect(probe.current?.facts.room?.questions[2].cast).toBe('late')
      } finally {
        vi.useRealTimers()
      }
    })

    it('a set with an unknown outcome, then closed: every member reads unknown, not not voted', async () => {
      setOpen()
      const { reread } = await renderFlow()
      answerBoth()
      sdk.vote.mockImplementationOnce(async () => {
        sdk.errors = { root: { vote: { message: 'errors.vote_unconfirmed' } } }
        return false
      })
      await act(async () => {
        await probe.current?.cast()
      })
      sdk.statuses = ['RESULTS', 'RESULTS', 'RESULTS']
      reread()
      await waitFor(() => expect(probe.current?.facts.room?.questions[1].state).toBe('closed'))
      expect(probe.current?.facts.room?.questions[1].cast).toBe('unknown')
      expect(probe.current?.facts.room?.questions[2].cast).toBe('unknown')
      // The whole vote is over (question 1 was cast), so the frame is the over-vote one, not a question's.
      expect(probe.current?.screen).toEqual({ kind: 'alreadyVoted' })
    })

    it('a partial landing is no other device and shows its error on the question still to vote', async () => {
      setOpen()
      await renderFlow()
      answerBoth()
      sdk.vote.mockImplementationOnce(async () => {
        sdk.checkVoted.push('q2')
        sdk.errors = { root: { vote: { message: 'errors.vote_partial' } } }
        return false
      })
      await act(async () => {
        await probe.current?.cast()
      })
      expect(probe.current?.state).toMatchObject({
        votedElsewhere: [],
        castError: 'errors.vote_partial',
        castQuestionId: 'q3',
      })
    })

    it('a set refused with every question already on chain: every question reads voted elsewhere', async () => {
      setOpen()
      await renderFlow()
      answerBoth()
      sdk.vote.mockImplementationOnce(async () => {
        sdk.checkVoted.push('q2', 'q3')
        sdk.errors = { root: { vote: { message: 'errors.vote_failed' } } }
        return false
      })
      await act(async () => {
        await probe.current?.cast()
      })
      expect(probe.current?.state.votedElsewhere).toEqual(['q2', 'q3'])
    })

    it('a set that grows while the voter is on it: the step is kept, the new question is asked', async () => {
      sdk.statuses = ['RESULTS', 'ONGOING', 'PAUSED']
      const { reread } = await renderFlow()
      act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
      expect(probe.current?.screen).toEqual({ kind: 'roomQuestion', index: 1, paused: false })
      sdk.statuses = ['RESULTS', 'ONGOING', 'ONGOING']
      reread()
      await waitFor(() => expect(probe.current?.form).toEqual([1, 2]))
      expect(probe.current?.screen).toEqual({ kind: 'question', index: 2, paused: false, set: true })
      act(() => sdk.watch?.({ '2': '1' }, { name: '2' }))
      await waitFor(() => expect(probe.current?.screen).toEqual({ kind: 'review', paused: false, set: true, index: 2 }))
    })

    it('a set that shrinks to one: its answer to a question that closed is not sent', async () => {
      sdk.statuses = ['RESULTS', 'ONGOING', 'ONGOING']
      const { reread } = await renderFlow()
      act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
      sdk.statuses = ['RESULTS', 'RESULTS', 'ONGOING']
      reread()
      await waitFor(() => expect(probe.current?.form).toBeNull())
      act(() => sdk.watch?.({ '2': '1' }, { name: '2' }))
      await act(async () => {
        await probe.current?.castQuestion(2)
      })
      expect(sdk.vote).toHaveBeenCalledTimes(1)
      expect(Object.keys(sdk.vote.mock.calls[0][0])).toEqual(['2'])
    })

    it('a question that closed since the press is cast with the open set answers, not alone', async () => {
      sdk.statuses = ['RESULTS', 'ONGOING', 'ONGOING']
      const { reread } = await renderFlow()
      answerBoth()
      sdk.statuses = ['RESULTS', 'RESULTS', 'ONGOING']
      reread()
      await waitFor(() => expect(probe.current?.facts.room?.questions[1].state).toBe('closed'))
      await act(async () => {
        await probe.current?.castQuestion(1)
      })
      expect(Object.keys(sdk.vote.mock.calls[0][0])).toEqual(['1', '2'])
    })

    it('"Enrere" from the set\'s second question, with the first locked, parks the set rather than going to welcome', async () => {
      setOpen()
      sdk.pendingVotes = { q2: true }
      await renderFlow()
      act(() => probe.current?.back(2))
      expect(probe.current?.screen).toEqual({ kind: 'roomOpen', index: 2 })
    })
  })
})

describe('VoterFlowProvider, an open set shown together (voterLayout together)', () => {
  beforeEach(() => {
    sdk.voterLayout = 'together'
  })

  // F: a paused together vote lists its visible questions on one screen (spec D4), cast in one batch.
  it('answers the open questions on one screen, with no stepped form, and casts them once (F)', async () => {
    sdk.statuses = ['RESULTS', 'ONGOING', 'ONGOING']
    await renderFlow()
    expect(probe.current?.facts).toMatchObject({ openSetTogether: true, allQuestions: true, showAll: false })
    expect(probe.current?.screen).toEqual({ kind: 'roomAll' })
    act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
    act(() => sdk.watch?.({ '2': '1' }, { name: '2' }))
    expect(probe.current?.screen).toEqual({ kind: 'roomAll' })
    expect(sdk.vote).not.toHaveBeenCalled()
    await act(async () => {
      await probe.current?.castGroup()
    })
    expect(sdk.vote).toHaveBeenCalledTimes(1)
    expect(sdk.vote.mock.calls[0][0]).toEqual({ '1': '0', '2': '1' })
  })

  it('a question that opens joins the same screen, and the answer is kept (F)', async () => {
    sdk.statuses = ['RESULTS', 'ONGOING', 'PAUSED']
    const { reread } = await renderFlow()
    act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
    expect(probe.current?.screen).toEqual({ kind: 'roomAll' })
    sdk.statuses = ['RESULTS', 'ONGOING', 'ONGOING']
    reread()
    await waitFor(() => expect(probe.current?.facts.room?.questions[2].state).toBe('open'))
    expect(probe.current?.screen).toEqual({ kind: 'roomAll' })
    expect(probe.current?.state.answers['1']).toBe('0')
  })

  it('with nothing open and nothing cast, F keeps the frame that says why (spec D4)', async () => {
    sdk.checkVoted = []
    sdk.statuses = ['PAUSED', 'PAUSED', 'PAUSED']
    await renderFlow()
    expect(probe.current?.facts.allQuestions).toBe(true)
    expect(probe.current?.screen.kind).not.toBe('roomAll')
  })

  // C, every question open: the open set on one screen, with its park and skip.
  it("parks and skips the open set on one screen: the set stays the form, so its wording is the set's (C)", async () => {
    sdk.initialStatus = undefined
    sdk.statuses = ['ONGOING', 'ONGOING', 'ONGOING']
    sdk.checkVoted = []
    await renderFlow()
    act(() => probe.current?.start())
    act(() => probe.current?.park(0))
    expect(probe.current?.screen).toEqual({ kind: 'roomOpen', index: 0 })
    expect(probe.current?.form).toEqual([0, 1, 2])
    act(() => probe.current?.resume(0))
    act(() => probe.current?.skip(0))
    expect(probe.current?.screen).toEqual({ kind: 'roomSkipped', index: 0 })
    expect(probe.current?.form).toEqual([0, 1, 2])
    expect(sdk.vote).not.toHaveBeenCalled()
  })

  // C once a question is not open acts as F (spec §Combinations), after its welcome (R19).
  it('a vote that did not start paused, a question closed: the welcome, its visible questions on one screen, then the voted view', async () => {
    sdk.initialStatus = undefined
    sdk.statuses = ['RESULTS', 'ONGOING', 'ONGOING']
    await renderFlow()
    expect(probe.current?.facts.openSetTogether).toBe(true)
    expect(probe.current?.screen).toEqual({ kind: 'welcome' })
    act(() => probe.current?.start())
    expect(probe.current?.screen).toEqual({ kind: 'roomAll' })
    act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
    act(() => sdk.watch?.({ '2': '1' }, { name: '2' }))
    sdk.vote.mockImplementationOnce(async () => {
      sdk.voteStatus = { q2: 'confirmed', q3: 'confirmed' }
      return 'vote-2'
    })
    await act(async () => {
      await probe.current?.castGroup()
    })
    expect(sdk.vote.mock.calls[0][0]).toEqual({ '1': '0', '2': '1' })
    await waitFor(() => expect(probe.current?.screen).toEqual({ kind: 'voted' }))
  })

  it('a vote that did not start paused, with every question open, runs in the room too', async () => {
    sdk.initialStatus = undefined
    sdk.statuses = ['ONGOING', 'ONGOING', 'ONGOING']
    sdk.checkVoted = []
    await renderFlow()
    expect(probe.current?.facts.room).not.toBeNull()
    act(() => probe.current?.start())
    expect(probe.current?.screen).toEqual({ kind: 'roomSet', set: [0, 1, 2], paused: false })
  })

  // A question this voter may not vote keeps the room, but none is closed to them: C stays the open set (spec C row).
  it('a vote that did not start paused, every question open, one not for this voter: still the open set', async () => {
    sdk.initialStatus = undefined
    sdk.statuses = ['ONGOING', 'ONGOING', 'ONGOING']
    sdk.checkVoted = []
    sdk.notEligible = ['q3']
    await renderFlow()
    act(() => probe.current?.start())
    expect(probe.current?.facts).toMatchObject({ allQuestions: false, browsable: false })
    expect(probe.current?.screen).toEqual({ kind: 'roomSet', set: [0, 1], paused: false })
  })

  it('a vote that did not start paused, paused as a whole: the classic paused screen, then the room with its answers', async () => {
    sdk.initialStatus = undefined
    sdk.statuses = ['ONGOING', 'ONGOING', 'ONGOING']
    sdk.checkVoted = []
    const { reread } = await renderFlow()
    act(() => probe.current?.start())
    act(() => sdk.watch?.({ '0': '1' }, { name: '0' }))
    sdk.status = 'PAUSED'
    sdk.statuses = ['PAUSED', 'PAUSED', 'PAUSED']
    reread()
    await waitFor(() => expect(probe.current?.facts.room).toBeNull())
    expect(probe.current?.screen).toMatchObject({ kind: 'question', paused: true })
    sdk.status = 'ONGOING'
    sdk.statuses = ['ONGOING', 'ONGOING', 'ONGOING']
    reread()
    await waitFor(() => expect(probe.current?.screen).toEqual({ kind: 'roomSet', set: [0, 1, 2], paused: false }))
    expect(probe.current?.state.answers['0']).toBe('1')
  })

  it('a vote that did not start paused: a cast that leaves a votable question uncast does not end on the voted view', async () => {
    sdk.initialStatus = undefined
    sdk.statuses = ['ONGOING', 'ONGOING', 'PAUSED']
    sdk.checkVoted = []
    await renderFlow()
    act(() => probe.current?.start())
    act(() => sdk.watch?.({ '0': '0' }, { name: '0' }))
    act(() => sdk.watch?.({ '1': '1' }, { name: '1' }))
    await act(async () => {
      await probe.current?.castQuestion(0)
    })
    expect(sdk.vote.mock.calls[0][0]).toEqual({ '0': '0', '1': '1' })
    expect(probe.current?.screen.kind).not.toBe('voted')
  })

  it('a vote that did not start paused: a cast the SDK refuses does not end on the voted view', async () => {
    sdk.initialStatus = undefined
    sdk.statuses = ['ONGOING', 'ONGOING', 'ONGOING']
    sdk.checkVoted = []
    sdk.vote.mockResolvedValueOnce(false)
    sdk.errors = { root: { vote: { message: 'errors.vote_failed' } } }
    await renderFlow()
    act(() => probe.current?.start())
    for (const key of ['0', '1', '2']) act(() => sdk.watch?.({ [key]: '0' }, { name: key }))
    await act(async () => {
      await probe.current?.castQuestion(0)
    })
    expect(sdk.vote).toHaveBeenCalledTimes(1)
    expect(probe.current?.screen.kind).not.toBe('voted')
  })

  it('a vote that started paused, shown together, ends on the voted view once everything is cast (spec D2)', async () => {
    sdk.initialStatus = 'PAUSED'
    sdk.voterLayout = 'together'
    sdk.statuses = ['ONGOING', 'ONGOING', 'ONGOING']
    sdk.checkVoted = []
    await renderFlow()
    for (const key of ['0', '1', '2']) act(() => sdk.watch?.({ [key]: '0' }, { name: key }))
    sdk.vote.mockImplementationOnce(async () => {
      sdk.voteStatus = { q1: 'confirmed', q2: 'confirmed', q3: 'confirmed' }
      return 'vote-2'
    })
    await act(async () => {
      await probe.current?.castQuestion(0)
    })
    expect(sdk.vote).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(probe.current?.screen).toEqual({ kind: 'voted' }))
  })

  it('a vote that did not start paused with one question left keeps the classic flow', async () => {
    sdk.initialStatus = undefined
    sdk.statuses = ['CANCELED', 'CANCELED', 'ONGOING']
    sdk.checkVoted = []
    await renderFlow()
    expect(probe.current?.facts.room).toBeNull()
    expect(probe.current?.screen.kind).not.toMatch(/^room/)
  })

  it('a paused together vote with every question open is one screen, cast in one batch', async () => {
    sdk.statuses = ['ONGOING', 'ONGOING', 'ONGOING']
    sdk.checkVoted = []
    await renderFlow()
    expect(probe.current?.facts.room).not.toBeNull()
    expect(probe.current?.screen).toEqual({ kind: 'roomAll' })
    act(() => sdk.watch?.({ '0': '0' }, { name: '0' }))
    act(() => sdk.watch?.({ '1': '1' }, { name: '1' }))
    act(() => sdk.watch?.({ '2': '0' }, { name: '2' }))
    await act(async () => {
      await probe.current?.castGroup()
    })
    expect(sdk.vote).toHaveBeenCalledTimes(1)
    expect(sdk.vote.mock.calls[0][0]).toEqual({ '0': '0', '1': '1', '2': '0' })
  })

  it('a vote with every question open and no together layout keeps the classic flow', async () => {
    sdk.voterLayout = undefined
    sdk.statuses = ['ONGOING', 'ONGOING', 'ONGOING']
    sdk.checkVoted = []
    await renderFlow()
    expect(probe.current?.facts.openSetTogether).toBe(false)
    expect(probe.current?.facts.room).toBeNull()
    expect(probe.current?.screen.kind).not.toMatch(/^room/)
  })

  it('a together vote with one question left open is not the room: the classic flow', async () => {
    sdk.statuses = ['CANCELED', 'CANCELED', 'ONGOING']
    sdk.checkVoted = []
    await renderFlow()
    expect(probe.current?.facts.openSetTogether).toBe(true)
    expect(probe.current?.facts.room).toBeNull()
    expect(probe.current?.screen.kind).not.toMatch(/^room/)
  })

  it('a together vote with every question open and cast: the voted view (spec D2)', async () => {
    sdk.statuses = ['ONGOING', 'ONGOING', 'ONGOING']
    sdk.checkVoted = ['q1', 'q2', 'q3']
    await renderFlow()
    expect(probe.current?.facts.room).not.toBeNull()
    expect(probe.current?.screen).toEqual({ kind: 'voted' })
  })
})

describe('VoterFlowProvider, every question on one screen (voterLayout together, voterQuestions all)', () => {
  beforeEach(() => {
    sdk.voterLayout = 'together'
    sdk.voterQuestions = 'all'
  })

  it('casts only the open questions, whatever answers the disabled ones hold', async () => {
    sdk.statuses = ['RESULTS', 'ONGOING', 'PAUSED']
    await renderFlow()
    expect(probe.current?.screen).toEqual({ kind: 'roomAll' })
    // Question 1 (closed, voted) and 3 (to open) hold answers too: neither is sent.
    act(() => sdk.watch?.({ '0': '1' }, { name: '0' }))
    act(() => sdk.watch?.({ '2': '1' }, { name: '2' }))
    act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
    await act(async () => {
      await probe.current?.castGroup()
    })
    expect(sdk.vote).toHaveBeenCalledTimes(1)
    expect(sdk.vote.mock.calls[0][0]).toEqual({ '1': '0' })
  })

  it('leaves out a paused question and an open one already voted', async () => {
    sdk.q3Votes = 1
    sdk.statuses = ['ONGOING', 'ONGOING', 'PAUSED']
    sdk.checkVoted = ['q1']
    await renderFlow()
    expect(probe.current?.facts.room?.questions.map((question) => question.state)).toEqual(['open', 'open', 'paused'])
    expect(probe.current?.facts.room?.questions[0].cast).toBe('recorded')
    act(() => sdk.watch?.({ '0': '1' }, { name: '0' }))
    act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
    act(() => sdk.watch?.({ '2': '1' }, { name: '2' }))
    await act(async () => {
      await probe.current?.castGroup()
    })
    expect(sdk.vote).toHaveBeenCalledTimes(1)
    expect(sdk.vote.mock.calls[0][0]).toEqual({ '1': '0' })
  })

  it('keeps the answers of a cast that landed, and only those, for the read-only questions', async () => {
    sdk.statuses = ['RESULTS', 'ONGOING', 'PAUSED']
    await renderFlow()
    act(() => sdk.watch?.({ '2': '1' }, { name: '2' }))
    act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
    await act(async () => {
      await probe.current?.castGroup()
    })
    expect(probe.current?.state.landed).toEqual({ '1': '0' })
  })

  it('a cast the check then finds voted elsewhere lands nothing: no answer is named for it', async () => {
    sdk.statuses = ['RESULTS', 'ONGOING', 'PAUSED']
    await renderFlow()
    act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
    sdk.vote.mockImplementationOnce(async () => {
      sdk.checkVoted = ['q1', 'q2']
      return false
    })
    await act(async () => {
      await probe.current?.castGroup()
    })
    expect(probe.current?.state.votedElsewhere).toEqual(['q2'])
    expect(probe.current?.state.sent['1']).toBe('0')
    expect(probe.current?.state.landed).toEqual({})
  })

  it('a question that closes while answered stays on the same screen and is left out of the cast', async () => {
    sdk.statuses = ['RESULTS', 'ONGOING', 'ONGOING']
    const { reread } = await renderFlow()
    act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
    act(() => sdk.watch?.({ '2': '1' }, { name: '2' }))
    sdk.statuses = ['RESULTS', 'ONGOING', 'RESULTS']
    reread()
    await waitFor(() => expect(probe.current?.facts.room?.questions[2].state).toBe('closed'))
    expect(probe.current?.screen).toEqual({ kind: 'roomAll' })
    await act(async () => {
      await probe.current?.castGroup()
    })
    expect(sdk.vote.mock.calls[0][0]).toEqual({ '1': '0' })
  })

  it('casts nothing when no question is open', async () => {
    sdk.statuses = ['RESULTS', 'PAUSED', 'PAUSED']
    await renderFlow()
    expect(probe.current?.screen).toEqual({ kind: 'roomAll' })
    await act(async () => {
      await probe.current?.castGroup()
    })
    expect(sdk.vote).not.toHaveBeenCalled()
  })

  it('a vote with one question left keeps the single room question', async () => {
    sdk.statuses = ['CANCELED', 'CANCELED', 'ONGOING']
    sdk.checkVoted = []
    await renderFlow()
    expect(probe.current?.screen.kind).not.toBe('roomAll')
  })

  it('without the together layout, every question stays one per screen', async () => {
    sdk.voterLayout = undefined
    sdk.statuses = ['RESULTS', 'ONGOING', 'PAUSED']
    await renderFlow()
    expect(probe.current?.screen).toEqual({ kind: 'roomQuestion', index: 1, paused: false })
  })
})

describe('VoterFlowProvider, browsing every question one per screen (voterQuestions all)', () => {
  beforeEach(() => {
    sdk.voterQuestions = 'all'
  })

  it('reads a question that is not open, stays on it when another opens, and opens the ballot of an open one', async () => {
    sdk.statuses = ['RESULTS', 'ONGOING', 'PAUSED']
    const { reread } = await renderFlow()
    expect(probe.current?.facts.browsable).toBe(true)
    expect(probe.current?.screen).toEqual({ kind: 'roomQuestion', index: 1, paused: false })
    act(() => probe.current?.readQuestion(2))
    expect(probe.current?.screen).toEqual({ kind: 'roomRead', index: 2 })
    sdk.statuses = ['RESULTS', 'ONGOING', 'ONGOING']
    reread()
    await waitFor(() => expect(probe.current?.facts.room?.questions[2].state).toBe('open'))
    expect(probe.current?.screen).toEqual({ kind: 'roomRead', index: 2 })
    act(() => probe.current?.readQuestion(1))
    expect(probe.current?.screen).toEqual({ kind: 'question', index: 1, paused: false, set: true })
  })

  it('reads a voted question with the answer this session landed, and none after a reload', async () => {
    sdk.statuses = ['RESULTS', 'ONGOING', 'PAUSED']
    const { unmount, reread } = await renderFlow()
    act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
    await act(async () => {
      await probe.current?.castQuestion(1)
    })
    sdk.checkVoted = ['q1', 'q2']
    reread()
    act(() => probe.current?.readQuestion(1))
    expect(probe.current?.screen).toEqual({ kind: 'roomRead', index: 1 })
    expect(probe.current?.state.landed['1']).toBe('0')
    unmount()
    await renderFlow()
    act(() => probe.current?.readQuestion(1))
    expect(probe.current?.screen).toEqual({ kind: 'roomRead', index: 1 })
    expect(probe.current?.state.landed['1']).toBeUndefined()
  })

  // Spec §Combinations: A in the room acts as D, B as E (B renders as A until D5).
  it.each([
    ['A', undefined, false],
    ['B', 'all' as const, true],
  ])('%s, once a question is not open, browses like its paused counterpart', async (_case, shown, showAll) => {
    sdk.initialStatus = undefined
    sdk.voterQuestions = shown
    sdk.statuses = ['RESULTS', 'ONGOING', 'ONGOING']
    await renderFlow()
    expect(probe.current?.facts).toMatchObject({ browsable: true, allQuestions: false, showAll })
    act(() => probe.current?.readQuestion(0))
    expect(probe.current?.screen).toEqual({ kind: 'roomRead', index: 0 })
  })

  // R2-AC5, D: with s off (here no `voterQuestions` key, read as 'open'), only the visible questions are browsed.
  it.each([
    ['open', 'open' as const],
    ['no key', undefined],
  ])(
    'a vote that shows only the open questions (%s) browses the voted ones, never one not open and uncast',
    async (_case, shown) => {
      sdk.voterQuestions = shown
      sdk.statuses = ['RESULTS', 'ONGOING', 'PAUSED']
      await renderFlow()
      expect(probe.current?.facts).toMatchObject({ browsable: true, showAll: false })
      act(() => probe.current?.readQuestion(2))
      expect(probe.current?.screen).toEqual({ kind: 'roomQuestion', index: 1, paused: false })
      act(() => probe.current?.readQuestion(0))
      expect(probe.current?.screen).toEqual({ kind: 'roomRead', index: 0 })
    }
  )
})
