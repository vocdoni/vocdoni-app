import { act, render, screen, waitFor } from '@testing-library/react'
import { AllProviders, createTestI18n } from '~src/test-utils'
import { useVoterFlow, type VoterFlow } from './flow-context'
import { QuestionReadOnly } from './parts/QuestionReadOnly'
import { ClosedScreen } from './screens/StateScreens'
import { VoterFlowProvider, VoterServerNow } from './VoterFlowProvider'

// A question-by-question vote: question 1 closed and voted, 2 open, 3 to open. The stubbed SDK state is fixed, so
// these tests read the facts and what `castQuestion` hands to `vote()`; the transitions run on the real SDK
// (VoterPage.room.test.tsx).
const sdk = vi.hoisted(() => ({
  // Bumped by the stub's `refreshVoter`: the SDK re-renders when a check lands, and so does this stub.
  checkVersion: 0,
  checkListeners: new Set<() => void>(),
  vote: vi.fn(
    async (_values: Record<string, unknown>, _options?: { only?: string[] }): Promise<string | false> => 'vote-2'
  ),
  // Vote ids the SDK publishes besides question 1's (`useElection().voteIds`).
  voteIds: {} as Record<string, string>,
  voteStatus: {} as Record<string, string>,
  voting: false,
  /** Secret questions whose encryption keys are not published yet. */
  awaitingKeys: [] as string[],
  /** Questions the check reads as closed while the process read still has them open. */
  closedByCheck: [] as string[],
  pendingVotes: {} as Record<string, true>,
  errors: {} as Record<string, unknown>,
  // What the voter check answers: the questions on chain for this voter, and the ones they may not vote.
  checkVoted: ['q1'] as string[],
  notEligible: [] as string[],
  // Metadata of question 2 (its creator's result setting), for a test that closes it.
  q2Metadata: undefined as Record<string, unknown> | undefined,
  // Makes question 2 a multiple choice of three options picking at least this many (up to two).
  q2MultiMin: undefined as number | undefined,
  // The answers the SDK left out of the last cast (`droppedQuestions`).
  dropped: [] as { questionId: string; reason?: string }[],
  // Holds the SDK's check of a cast until released, to let a sign-out overtake it.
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
  // The creator's layout choice, on every question's metadata (`voterLayout`); unset for a vote that predates it
  // (together unless it started paused).
  voterLayout: undefined as 'together' | 'oneByOne' | undefined,
  // Which questions its voters see (`voterQuestions`); unset for a vote that predates it.
  voterQuestions: undefined as 'all' | 'open' | undefined,
  endDate: '2099-12-01T19:00:00.000Z',
  // Whether a voter is identified (`useElection().connected`).
  connected: true,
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
    secretUntilTheEnd: sdk.awaitingKeys.includes(`q${n}`),
    metadata,
  })
  // One object per read, so a test that changes the read gives the provider a new process, as a poll would.
  let cached: { key: string; value: unknown } | undefined
  const electionOf = () => {
    const key = `${sdk.q3Votes}|${sdk.statuses.join(',')}|${sdk.endDate}|${sdk.initialStatus}|${sdk.voterLayout}|${sdk.voterQuestions}|${sdk.awaitingKeys}`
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
      {
        ...question(
          2,
          sdk.statuses[1],
          ended(sdk.statuses[1], '2026-06-15T10:41:00.000Z'),
          3,
          withLayout(sdk.q2Metadata)
        ),
        ...(sdk.q2MultiMin === undefined
          ? {}
          : {
              type: 'multichoice',
              choices: [0, 1, 2].map((value) => ({ title: { default: `Option ${value}` }, value })),
              typeSetup: { maxChoices: 2, minChoices: sdk.q2MultiMin, uniqueChoices: false },
              // As the SDK's pick-slot protocol: a value beyond the options is an abstain slot, so min 0 is valid.
              ballotProtocol: {
                maxCount: 2,
                maxValue: 4,
                maxVoteOverwrites: 0,
                costExponent: 1,
                uniqueValues: true,
                maxTotalCost: 0,
                costFromWeight: false,
              },
            }),
      },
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
        canVote: !sdk.notEligible.includes(questionId),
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
    get connected() {
      return sdk.connected
    },
    authToken: 'tok',
    check,
    clearVoter: () => undefined,
    get voting() {
      return sdk.voting
    },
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
      return ids.map((questionId) => ({
        questionId,
        hasVoted: sdk.checkVoted.includes(questionId),
        canVote: !sdk.notEligible.includes(questionId),
        ...(sdk.closedByCheck.includes(questionId) ? { votableNow: false, reason: 'closed' } : {}),
      }))
    },
    voterLoaded: true,
    voterError: null,
    isInCensus: true,
    zeroWeight: false,
    endedByServer: false,
    refreshVoter: () => {
      sdk.checkVersion += 1
      for (const listener of sdk.checkListeners) listener()
    },
    hasVoted: false,
    isAbleToVote: true,
    get voteIds() {
      return { ...(sdk.checkVoted.includes('q1') ? { q1: 'vote-1' } : {}), ...sdk.voteIds }
    },
    weight: null,
  }
  const form = {
    fmethods,
    vote: (values: Record<string, unknown>, options?: { only?: string[] }) => sdk.vote(values, options),
  }
  const { useSyncExternalStore } = await import('react')
  const subscribe = (listener: () => void) => {
    sdk.checkListeners.add(listener)
    return () => sdk.checkListeners.delete(listener)
  }
  return {
    ...actual,
    useElection: () => {
      useSyncExternalStore(subscribe, () => sdk.checkVersion)
      return state
    },
    useQuestionsForm: () => form,
  }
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
  sdk.voteIds = {}
  sdk.voteStatus = {}
  sdk.voting = false
  sdk.awaitingKeys = []
  sdk.closedByCheck = []
  sdk.pendingVotes = {}
  sdk.errors = {}
  sdk.checkVoted = ['q1']
  sdk.notEligible = []
  sdk.q2Metadata = undefined
  sdk.dropped = []
  sdk.holdCheck = undefined
  sdk.checkCalls = 0
  sdk.clearErrors.mockClear()
  sdk.q3Votes = 0
  sdk.q2MultiMin = undefined
  sdk.voterLayout = undefined
  sdk.voterQuestions = undefined
  vi.restoreAllMocks()
  sdk.statuses = ['RESULTS', 'ONGOING', 'PAUSED']
  sdk.initialStatus = 'PAUSED'
  sdk.status = 'ONGOING'
  sdk.endDate = '2099-12-01T19:00:00.000Z'
  sdk.connected = true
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
  it('lists the answers the SDK left out of the last cast by question index, with its reason', async () => {
    const { reread } = await renderFlow()
    expect(probe.current?.dropped).toEqual([])
    sdk.dropped = [{ questionId: 'q3', reason: 'closed' }]
    reread()
    expect(probe.current?.dropped).toEqual([{ index: 2, reason: 'closed' }])
    expect(probe.current?.state.dropped).toEqual([{ questionId: 'q3', reason: 'closed' }])
  })

  // A cast that fails and drops an answer: the frame names the dropped answer, unless the SDK's sentence already does.
  it('casts nothing for an unanswered question, nor twice at once', async () => {
    await renderFlow()
    await act(async () => {
      await probe.current?.castQuestion(1)
    })
    expect(sdk.vote).not.toHaveBeenCalled()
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
    // The form resets when a read changes the ballot: its errors are cleared while the re-check is held.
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
  // An earlier cast of this device whose outcome was unknown may have landed: the re-check finding it is this device's
  // vote, not one cast from another device.
  it("a refusal the voter walked away from still reads as late once the question's end is read", async () => {
    const endedAt = Date.parse('2026-06-15T10:41:00.000Z')
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(endedAt + 1_000)
    try {
      const { reread } = await renderFlow()
      await castOpenQuestionForLateness()
      act(() => probe.current?.goTo({ name: 'summary' }))
      expect(probe.current?.state.castError).toBeNull()
      sdk.statuses = ['RESULTS', 'RESULTS', 'PAUSED']
      reread()
      expect(probe.current?.facts.room?.questions[1].cast).toBe('late')
    } finally {
      vi.useRealTimers()
    }
  })

  it('a partial failure with one unknown outcome leaves that question uncertain', async () => {
    await renderFlow()
    act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
    sdk.vote.mockResolvedValueOnce(false)
    const failed = [{ questionId: 'q2', code: 'outcome_unknown', error: undefined }]
    sdk.errors = { root: { vote: { type: 'vote', message: 'errors.vote_partial', code: 'partial', failed } } }
    sdk.pendingVotes = { q2: true }
    sdk.voteStatus = { q2: 'failed' }
    await act(async () => {
      await probe.current?.castQuestion(1)
    })
    expect(probe.current?.state.uncertain).toEqual(['q2'])
  })

  it("settles an earlier unknown-outcome cast as this device's vote when a retry is refused (gate-3 F4)", async () => {
    await renderFlow()
    act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
    sdk.vote.mockResolvedValueOnce(false)
    sdk.errors = {
      root: {
        vote: {
          type: 'vote',
          message: 'errors.vote_unconfirmed',
          code: 'outcome_unknown',
          error: undefined,
          failed: [],
        },
      },
    }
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
    const checksBefore = sdk.checkCalls
    act(() => {
      void probe.current?.castQuestion(1)
    })
    await waitFor(() => expect(sdk.checkCalls).toBeGreaterThan(checksBefore))
    act(() => probe.current?.signOut())
    await act(async () => {
      release()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(probe.current?.state.votedElsewhere).toEqual([])
    expect(probe.current?.casting).toBe(false)
  })

  it('says a confirmed question is on chain with the flow notice, whatever the SDK helper answers (#118)', async () => {
    sdk.voteStatus = { q2: 'confirmed' }
    await renderFlow()
    expect(probe.current?.lockedNotice('q2')).toBe('vote.disabled.voted')
    expect(probe.current?.lockedNotice('q1')).toBe('vote.disabled.voted')
    expect(probe.current?.lockedNotice('q3')).toBeUndefined()
  })

  it('a stored vote held back by an early close does not read as being sent again', async () => {
    sdk.pendingVotes = { q2: true, q3: true }
    sdk.closedByCheck = ['q1', 'q2']
    await renderFlow()
    expect(probe.current?.lockedNotice('q2')).toBe('vote.disabled.question_not_open')
    expect(probe.current?.lockedNotice('q3')).toBe('vote.pending_resend')
  })

  it('counts a locked question as answered, with nothing picked on it', async () => {
    sdk.voteStatus = { q2: 'confirmed' }
    await renderFlow()
    expect(probe.current?.facts.answered).toEqual([true, true, false])
  })

  it('a trusted clock past the end closes the room, as before', async () => {
    sdk.endDate = new Date(Date.now() - 60_000).toISOString()
    await renderFlow(Date.now())
    expect(probe.current?.facts.room?.voteState).toBe('closed')
  })

  // No room reads the question (an all-at-once process): the refusal blames the room, never this voter's eligibility.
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

    it('a set that shrinks to one: its answer to a question that closed is not sent', async () => {
      sdk.statuses = ['RESULTS', 'ONGOING', 'ONGOING']
      const { reread } = await renderFlow()
      act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
      sdk.statuses = ['RESULTS', 'RESULTS', 'ONGOING']
      reread()
      await waitFor(() => expect(probe.current?.facts.room?.questions[1].state).toBe('closed'))
      act(() => sdk.watch?.({ '2': '1' }, { name: '2' }))
      await act(async () => {
        await probe.current?.castQuestion(2)
      })
      expect(sdk.vote).toHaveBeenCalledTimes(1)
      expect(Object.keys(sdk.vote.mock.calls[0][0])).toEqual(['2'])
    })
  })
})

describe('VoterFlowProvider, an open set shown together (voterLayout together)', () => {
  beforeEach(() => {
    sdk.voterLayout = 'together'
  })

  // F: a paused together vote lists its visible questions on one screen, cast in one batch.
  it('answers the open questions on one screen, with no stepped form, and casts them once (F)', async () => {
    sdk.statuses = ['RESULTS', 'ONGOING', 'ONGOING']
    await renderFlow()
    expect(probe.current?.facts).toMatchObject({ openSetTogether: true, allQuestions: true })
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

  it('with nothing open and nothing cast, F still lists every question', async () => {
    sdk.checkVoted = []
    sdk.statuses = ['PAUSED', 'PAUSED', 'PAUSED']
    await renderFlow()
    expect(probe.current?.facts.allQuestions).toBe(true)
    expect(probe.current?.screen).toEqual({ kind: 'roomAll' })
  })

  // C, every question open: the open set on one screen.
  // C once a question is not open acts as F.
  // A question this voter may not vote keeps the room, but none is closed to them: C stays the open set.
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

  it('a together vote with every question open and cast: the voted view (spec D2)', async () => {
    sdk.statuses = ['ONGOING', 'ONGOING', 'ONGOING']
    sdk.checkVoted = ['q1', 'q2', 'q3']
    await renderFlow()
    expect(probe.current?.facts.room).not.toBeNull()
    expect(probe.current?.screen).toEqual({ kind: 'voted' })
  })
})

describe('VoterFlowProvider, every question on one screen (voterLayout together)', () => {
  beforeEach(() => {
    sdk.voterLayout = 'together'
  })

  it('a vote with no stored layout that did not start paused shows its open set together', async () => {
    sdk.initialStatus = undefined
    sdk.voterLayout = undefined
    sdk.statuses = ['ONGOING', 'ONGOING', 'ONGOING']
    sdk.checkVoted = []
    await renderFlow()
    expect(probe.current?.facts.openSetTogether).toBe(true)
    expect(probe.current?.screen).toEqual({ kind: 'roomSet', set: [0, 1, 2] })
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
    // On a plain census the SDK recovers the vote id of a vote cast elsewhere: no proof the cast landed.
    sdk.vote.mockImplementationOnce(async () => {
      sdk.checkVoted = ['q1', 'q2']
      sdk.voteIds = { q2: 'vote-elsewhere' }
      return false
    })
    await act(async () => {
      await probe.current?.castGroup()
    })
    expect(probe.current?.state.votedElsewhere).toEqual(['q2'])
    expect(probe.current?.state.sent['1']).toBe('0')
    expect(probe.current?.state.landed).toEqual({})
  })

  // Renders the together screen with question 2 read-only once recorded, and runs a cast whose SDK status passes
  // through `inFlight` (rendered while the cast runs) before it ends on `final`.
  const castTwoHeld = async (inFlight: Record<string, string>, final: Record<string, string>) => {
    sdk.statuses = ['RESULTS', 'ONGOING', 'ONGOING']
    const ReadOnlyQ2 = () =>
      useVoterFlow().facts.room?.questions[1].cast === 'recorded' ? <QuestionReadOnly index={1} /> : null
    const view = () => (
      <AllProviders>
        <VoterFlowProvider brand={{ branded: false, name: 'Ateneu' }}>
          <Probe />
          <ReadOnlyQ2 />
        </VoterFlowProvider>
      </AllProviders>
    )
    const { rerender } = render(view())
    await waitFor(() => expect(probe.current?.facts.membership).toBe('ok'))
    act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
    act(() => sdk.watch?.({ '2': '1' }, { name: '2' }))
    let finish: () => void = () => undefined
    sdk.vote.mockImplementationOnce(
      () =>
        new Promise<string | false>(
          (resolve) =>
            (finish = () => {
              sdk.checkVoted = ['q1', 'q2']
              sdk.voteStatus = final
              sdk.errors = { root: { vote: { message: 'errors.vote_failed' } } }
              resolve(false)
            })
        )
    )
    let cast: Promise<void> | undefined
    act(() => {
      cast = probe.current?.castGroup()
    })
    sdk.voteStatus = inFlight
    rerender(view())
    await act(async () => {
      finish()
      await cast
    })
  }

  it('a cast of two that lands one keeps its answer, and says the failure on the other', async () => {
    // The SDK signs and sends both questions; the relay confirms question 2 and refuses question 3.
    await castTwoHeld({ q2: 'submitting', q3: 'submitting' }, { q2: 'confirmed', q3: 'failed' })
    expect(probe.current?.state).toMatchObject({
      landed: { '1': '0' },
      votedElsewhere: [],
      castError: 'errors.vote_failed',
      castQuestionId: 'q3',
    })
    // The read-only question ticks the answer that landed, as for a set that landed whole.
    expect(await screen.findByRole('radio', { name: 'Yes' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'No' })).not.toBeChecked()
  })

  it('a cast of two that fails on one, while the other is found on chain unrelayed, names no answer for it', async () => {
    // Another device cast question 2 while this page was stale: the SDK's own check marks it 'confirmed' as the cast
    // begins, and signs and sends question 3 alone, which the relay refuses.
    await castTwoHeld({ q2: 'confirmed', q3: 'submitting' }, { q2: 'confirmed', q3: 'failed' })
    expect(probe.current?.state).toMatchObject({
      landed: {},
      votedElsewhere: ['q2'],
      castError: 'errors.vote_failed',
      castQuestionId: 'q3',
    })
    expect(await screen.findByRole('radio', { name: 'Yes' })).not.toBeChecked()
    expect(screen.getByRole('radio', { name: 'No' })).not.toBeChecked()
  })

  it('a set whose earlier cast had an unknown outcome, found whole on chain, names its answers', async () => {
    sdk.statuses = ['RESULTS', 'ONGOING', 'ONGOING']
    await renderFlow()
    act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
    act(() => sdk.watch?.({ '2': '1' }, { name: '2' }))
    sdk.vote.mockImplementationOnce(async () => {
      sdk.errors = {
        root: {
          vote: {
            type: 'vote',
            message: 'errors.vote_unconfirmed',
            code: 'outcome_unknown',
            error: undefined,
            failed: [],
          },
        },
      }
      return false
    })
    await act(async () => {
      await probe.current?.castGroup()
    })
    expect(probe.current?.state.uncertain).toEqual(['q2', 'q3'])
    sdk.vote.mockImplementationOnce(async () => {
      sdk.checkVoted = ['q1', 'q2', 'q3']
      sdk.errors = { root: { vote: { message: 'errors.vote_failed' } } }
      return false
    })
    await act(async () => {
      await probe.current?.castGroup()
    })
    expect(probe.current?.state).toMatchObject({ landed: { '1': '0', '2': '1' }, votedElsewhere: [] })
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
})

describe('VoterFlowProvider, the walk', () => {
  const answerQ2 = () => act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
  // The SDK's relay confirms question 2 during the cast (`voteStatus`), as only a relay of this device does.
  const relaysQ2 = () =>
    sdk.vote.mockImplementationOnce(async () => {
      sdk.voteStatus = { ...sdk.voteStatus, q2: 'confirmed' }
      return 'vote-2'
    })

  it('lands on the first votable question and stores it in history once, without a new entry', async () => {
    const replace = vi.spyOn(window.history, 'replaceState')
    const push = vi.spyOn(window.history, 'pushState')
    await renderFlow()
    await waitFor(() => expect(probe.current?.screen).toEqual({ kind: 'question', index: 1, votable: true }))
    expect(probe.current?.walk).toEqual([0, 1, 2])
    expect(probe.current?.state.step).toEqual({ name: 'question', index: 1 })
    expect(replace.mock.calls.map(([state]) => (state as { voterStep?: unknown })?.voterStep)).toContainEqual({
      name: 'question',
      index: 1,
    })
    expect(push).not.toHaveBeenCalled()
  })

  it('moves to any question of the walk and to the summary, and Back restores the step', async () => {
    await renderFlow()
    act(() => probe.current?.goTo({ name: 'question', index: 0 }))
    expect(probe.current?.screen).toEqual({ kind: 'question', index: 0, votable: false })
    expect(window.history.state.voterStep).toEqual({ name: 'question', index: 0 })
    // A question to open, read-only: the vote started paused and it has no votes.
    act(() => probe.current?.goTo({ name: 'question', index: 2 }))
    expect(probe.current?.screen).toEqual({ kind: 'question', index: 2, votable: false })
    act(() => probe.current?.goTo({ name: 'summary' }))
    expect(probe.current?.screen).toEqual({ kind: 'summary' })
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate', { state: { voterStep: { name: 'question', index: 0 } } }))
    })
    expect(probe.current?.screen).toEqual({ kind: 'question', index: 0, votable: false })
  })

  it('Forward after Back restores the later step', async () => {
    await renderFlow()
    act(() => probe.current?.goTo({ name: 'question', index: 0 }))
    act(() => probe.current?.goTo({ name: 'summary' }))
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate', { state: { voterStep: { name: 'question', index: 0 } } }))
    })
    expect(probe.current?.screen).toEqual({ kind: 'question', index: 0, votable: false })
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate', { state: { voterStep: { name: 'summary' } } }))
    })
    expect(probe.current?.screen).toEqual({ kind: 'summary' })
  })

  it('a step from history is ignored while nobody is identified', async () => {
    const { reread } = await renderFlow()
    act(() => probe.current?.signOut())
    sdk.connected = false
    reread()
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate', { state: { voterStep: { name: 'question', index: 0 } } }))
    })
    expect(probe.current?.state.step).toBeNull()
    sdk.connected = true
    reread()
    await waitFor(() => expect(probe.current?.screen).toEqual({ kind: 'question', index: 1, votable: true }))
  })

  it('a question that opens while the voter reads it turns votable in place', async () => {
    const { reread } = await renderFlow()
    act(() => probe.current?.goTo({ name: 'question', index: 2 }))
    sdk.statuses = ['RESULTS', 'ONGOING', 'ONGOING']
    reread()
    await waitFor(() => expect(probe.current?.screen).toEqual({ kind: 'question', index: 2, votable: true }))
  })

  it('casts the question alone, naming it in `only`, and the last cast moves to the summary', async () => {
    await renderFlow()
    answerQ2()
    relaysQ2()
    await act(async () => {
      await probe.current?.castQuestion(1)
    })
    expect(sdk.vote).toHaveBeenCalledTimes(1)
    expect(sdk.vote.mock.calls[0]).toEqual([{ '1': '0' }, { only: ['q2'] }])
    expect(probe.current?.state).toMatchObject({
      castQuestionId: 'q2',
      castError: null,
      castDone: true,
      justCast: true,
    })
    expect(probe.current?.screen).toEqual({ kind: 'summary' })
  })

  it('a cast that leaves another question votable moves to the next question, not the summary', async () => {
    sdk.statuses = ['RESULTS', 'ONGOING', 'ONGOING']
    await renderFlow()
    answerQ2()
    relaysQ2()
    await act(async () => {
      await probe.current?.castQuestion(1)
    })
    expect(sdk.vote.mock.calls[0][1]).toEqual({ only: ['q2'] })
    expect(probe.current?.state.castDone).toBe(false)
    expect(probe.current?.screen).toEqual({ kind: 'question', index: 2, votable: true })
  })

  it('the relay confirming the question is a landing, though the cast reports another question failed', async () => {
    sdk.statuses = ['RESULTS', 'ONGOING', 'ONGOING']
    await renderFlow()
    answerQ2()
    sdk.vote.mockImplementationOnce(async () => {
      sdk.voteStatus = { q2: 'confirmed', q3: 'failed' }
      sdk.errors = { root: { vote: { message: 'errors.vote_failed' } } }
      return false
    })
    await act(async () => {
      await probe.current?.castQuestion(1)
    })
    expect(probe.current?.state.castError).toBeNull()
    expect(probe.current?.state.landed).toEqual({ '1': '0' })
    expect(probe.current?.screen).toEqual({ kind: 'question', index: 2, votable: true })
  })

  it('a question the check then finds on chain was voted elsewhere: nothing landed, no error', async () => {
    await renderFlow()
    answerQ2()
    // On a plain census the SDK recovers the vote id of a vote cast elsewhere: no proof the cast landed.
    sdk.vote.mockImplementationOnce(async () => {
      sdk.checkVoted = ['q1', 'q2']
      sdk.voteIds = { q2: 'vote-elsewhere' }
      return false
    })
    await act(async () => {
      await probe.current?.castQuestion(1)
    })
    expect(probe.current?.state).toMatchObject({ votedElsewhere: ['q2'], castError: null, landed: {} })
  })

  it('an unknown outcome keeps the voter on the question, with the sentence and the doubt on it', async () => {
    await renderFlow()
    answerQ2()
    // The SDK leaves an unknown outcome's stored vote 'failed', so it is re-sent ('Try again').
    sdk.pendingVotes = { q2: true }
    sdk.voteStatus = { q2: 'failed' }
    sdk.vote.mockResolvedValueOnce(false)
    sdk.errors = {
      root: {
        vote: {
          type: 'vote',
          message: 'errors.vote_unconfirmed',
          code: 'outcome_unknown',
          error: undefined,
          failed: [],
        },
      },
    }
    await act(async () => {
      await probe.current?.castQuestion(1)
    })
    expect(probe.current?.state).toMatchObject({ castQuestionId: 'q2', castUnconfirmed: true, uncertain: ['q2'] })
    expect(probe.current?.screen).toEqual({ kind: 'question', index: 1, votable: true })
  })

  it('a refusal for eligibility says the voter may no longer vote this question, and is not dated as late', async () => {
    await renderFlow()
    answerQ2()
    sdk.vote.mockResolvedValueOnce(false)
    sdk.errors = { root: { vote: { message: 'errors.vote_eligibility_changed' } } }
    await act(async () => {
      await probe.current?.castQuestion(1)
    })
    expect(probe.current?.state).toMatchObject({
      castError: 'errors.vote_ineligible_question',
      castQuestionId: 'q2',
      castFailedAt: null,
    })
  })

  it('a failed cast keeps the voter on the question; moving away drops its sentence', async () => {
    await renderFlow()
    answerQ2()
    sdk.vote.mockResolvedValueOnce(false)
    sdk.errors = { root: { vote: { message: 'errors.vote_failed' } } }
    await act(async () => {
      await probe.current?.castQuestion(1)
    })
    expect(probe.current?.state).toMatchObject({ castError: 'errors.vote_failed', castQuestionId: 'q2' })
    expect(probe.current?.screen).toEqual({ kind: 'question', index: 1, votable: true })
    act(() => probe.current?.goTo({ name: 'summary' }))
    expect(probe.current?.state.castError).toBeNull()
  })

  // The browser's Back cannot be turned off while a cast runs: the step is put back, so the cast's outcome is seen.
  const castHeld = (settle: (resolve: (value: string | false) => void) => void) => {
    let finish: () => void = () => undefined
    sdk.vote.mockImplementationOnce(() => new Promise<string | false>((resolve) => (finish = () => settle(resolve))))
    let cast: Promise<void> | undefined
    act(() => {
      cast = probe.current?.castQuestion(1)
    })
    return async () => {
      await act(async () => {
        finish()
        await cast
      })
    }
  }
  const back = (state: unknown) =>
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate', { state }))
    })

  it('Back during a cast that fails keeps the voter on the question, with the sentence', async () => {
    await renderFlow()
    answerQ2()
    const settle = castHeld((resolve) => {
      sdk.voteStatus = { q2: 'failed' }
      sdk.errors = { root: { vote: { message: 'errors.vote_failed' } } }
      resolve(false)
    })
    back({ voterStep: { name: 'question', index: 0 } })
    expect(probe.current?.screen).toEqual({ kind: 'question', index: 1, votable: true })
    expect(window.history.state.voterStep).toEqual({ name: 'question', index: 1 })
    await settle()
    expect(probe.current?.state).toMatchObject({ castError: 'errors.vote_failed', castQuestionId: 'q2' })
    expect(probe.current?.screen).toEqual({ kind: 'question', index: 1, votable: true })
  })

  it('Back during a cast that lands goes on as a cast without Back does', async () => {
    sdk.statuses = ['RESULTS', 'ONGOING', 'ONGOING']
    await renderFlow()
    answerQ2()
    const settle = castHeld((resolve) => {
      sdk.voteStatus = { q2: 'confirmed' }
      resolve('vote-2')
    })
    back({ voterStep: { name: 'question', index: 0 } })
    await settle()
    expect(probe.current?.state.landed).toEqual({ '1': '0' })
    expect(probe.current?.screen).toEqual({ kind: 'question', index: 2, votable: true })
    expect(window.history.state.voterStep).toEqual({ name: 'question', index: 2 })
  })

  it('Back past the walk during a cast is not held: the page it leaves for is not given a step', async () => {
    await renderFlow()
    answerQ2()
    const settle = castHeld((resolve) => {
      sdk.voteStatus = { q2: 'confirmed' }
      resolve('vote-2')
    })
    const push = vi.spyOn(window.history, 'pushState')
    back(null)
    expect(push).not.toHaveBeenCalled()
    await settle()
  })

  it('goTo does nothing while a cast runs', async () => {
    await renderFlow()
    answerQ2()
    let land: (value: string) => void = () => undefined
    sdk.vote.mockImplementationOnce(() => new Promise<string>((resolve) => (land = resolve)))
    let cast: Promise<void> | undefined
    act(() => {
      cast = probe.current?.castQuestion(1)
    })
    act(() => probe.current?.goTo({ name: 'question', index: 0 }))
    expect(probe.current?.state.step).toEqual({ name: 'question', index: 1 })
    await act(async () => {
      land('vote-2')
      await cast
    })
  })

  it('a vote that stored the removed questions choice walks every question of the voter', async () => {
    sdk.voterQuestions = 'open'
    await renderFlow()
    expect(probe.current?.walk).toEqual([0, 1, 2])
    expect(probe.current?.facts.openSetTogether).toBe(false)
  })

  it('a step from history that is not on the walk lands the voter again', async () => {
    await renderFlow()
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate', { state: { voterStep: { name: 'review' } } }))
    })
    await waitFor(() => expect(probe.current?.screen).toEqual({ kind: 'question', index: 1, votable: true }))
  })

  it('a vote that did not start paused walks too, and a paused question of it reads paused', async () => {
    sdk.initialStatus = undefined
    sdk.voterLayout = 'oneByOne'
    sdk.statuses = ['ONGOING', 'ONGOING', 'PAUSED']
    sdk.checkVoted = []
    await renderFlow()
    await waitFor(() => expect(probe.current?.screen).toEqual({ kind: 'question', index: 0, votable: true }))
    expect(probe.current?.facts.room?.questions[2].state).toBe('paused')
    expect(probe.current?.facts.byQuestion).toBe(false)
  })

  // The walk casts one question at a time: question 3, never reached, is not one of the answers that failed.
  it('a cast that fails as the vote closes counts only the questions tried on the closed screen', async () => {
    sdk.initialStatus = undefined
    sdk.voterLayout = 'oneByOne'
    sdk.statuses = ['ONGOING', 'ONGOING', 'ONGOING']
    const i18nInstance = await createTestI18n({
      resources: { en: { common: { 'voter.closed.partly_cast': 'Only {{count}} of your {{total}} answers' } } },
    })
    const ClosedOnly = () => (useVoterFlow().screen.kind === 'closed' ? <ClosedScreen /> : null)
    const closedTree = () => (
      <AllProviders i18nInstance={i18nInstance}>
        <VoterFlowProvider brand={{ branded: false, name: 'Ateneu' }}>
          <Probe />
          <ClosedOnly />
        </VoterFlowProvider>
      </AllProviders>
    )
    const view = render(closedTree())
    await waitFor(() => expect(probe.current?.screen).toEqual({ kind: 'question', index: 1, votable: true }))
    answerQ2()
    sdk.vote.mockImplementationOnce(async () => {
      sdk.voteStatus = { q2: 'failed' }
      sdk.errors = { root: { vote: { message: 'errors.vote_failed' } } }
      return false
    })
    await act(async () => {
      await probe.current?.castQuestion(1)
    })
    expect(probe.current?.state).toMatchObject({ castError: 'errors.vote_failed', castQuestionId: 'q2' })
    sdk.statuses = ['ENDED', 'ENDED', 'ENDED']
    sdk.status = 'ENDED'
    view.rerender(closedTree())
    await waitFor(() => expect(probe.current?.screen).toEqual({ kind: 'closed' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Only 1 of your 2 answers')
  })

  it('a vote paused as a whole lands on the summary, with the pause known to every screen', async () => {
    sdk.initialStatus = undefined
    sdk.voterLayout = 'oneByOne'
    sdk.statuses = ['PAUSED', 'PAUSED', 'PAUSED']
    sdk.status = 'PAUSED'
    sdk.checkVoted = []
    await renderFlow()
    await waitFor(() => expect(probe.current?.screen).toEqual({ kind: 'summary' }))
    expect(probe.current?.facts.wholePause).toBe(true)
  })
})

describe('VoterFlowProvider, a together vote', () => {
  beforeEach(() => {
    sdk.voterLayout = 'together'
    sdk.initialStatus = undefined
    sdk.statuses = ['ONGOING', 'ONGOING', 'ONGOING']
    sdk.checkVoted = []
  })

  it('casts the open set once, naming each of its questions in `only`', async () => {
    await renderFlow()
    expect(probe.current?.screen).toEqual({ kind: 'roomSet', set: [0, 1, 2] })
    expect(probe.current?.walk).toEqual([])
    act(() => sdk.watch?.({ '0': '0' }, { name: '0' }))
    act(() => sdk.watch?.({ '1': '1' }, { name: '1' }))
    act(() => sdk.watch?.({ '2': '0' }, { name: '2' }))
    await act(async () => {
      await probe.current?.castGroup()
    })
    expect(sdk.vote).toHaveBeenCalledTimes(1)
    expect(sdk.vote.mock.calls[0][1]).toEqual({ only: ['q1', 'q2', 'q3'] })
  })

  it('casts the answered questions and leaves an empty one open, then lets it be voted alone', async () => {
    sdk.statuses = ['ONGOING', 'ONGOING', 'CANCELED']
    await renderFlow()
    expect(probe.current?.screen).toEqual({ kind: 'roomSet', set: [0, 1] })
    act(() => sdk.watch?.({ '0': '0' }, { name: '0' }))
    sdk.vote.mockImplementationOnce(async () => {
      sdk.checkVoted = ['q1']
      sdk.voteIds = { q1: 'vote-1' }
      return 'vote-1'
    })
    await act(async () => {
      await probe.current?.castGroup()
    })
    expect(sdk.vote).toHaveBeenCalledTimes(1)
    expect(sdk.vote.mock.calls[0][0]).toEqual({ '0': '0' })
    expect(sdk.vote.mock.calls[0][1]).toEqual({ only: ['q1'] })
    expect(probe.current?.state.landed).toEqual({ '0': '0' })
    expect(probe.current?.screen).toEqual({ kind: 'roomAll' })
    expect(probe.current?.screen).not.toEqual({ kind: 'voted' })
    act(() => sdk.watch?.({ '1': '1' }, { name: '1' }))
    sdk.vote.mockImplementationOnce(async () => {
      sdk.checkVoted = ['q1', 'q2']
      sdk.voteIds = { q1: 'vote-1', q2: 'vote-2' }
      return 'vote-2'
    })
    await act(async () => {
      await probe.current?.castGroup()
    })
    expect(sdk.vote).toHaveBeenCalledTimes(2)
    expect(sdk.vote.mock.calls[1][1]).toEqual({ only: ['q2'] })
    expect(probe.current?.screen).toEqual({ kind: 'voted' })
  })

  it('refuses an answer started and not valid, naming that question, and sends nothing', async () => {
    sdk.statuses = ['ONGOING', 'ONGOING', 'CANCELED']
    sdk.q2MultiMin = 2
    await renderFlow()
    act(() => sdk.watch?.({ '0': '0' }, { name: '0' }))
    act(() => sdk.watch?.({ '1': ['1'] }, { name: '1' }))
    await act(async () => {
      await probe.current?.castGroup()
    })
    expect(sdk.vote).not.toHaveBeenCalled()
    expect(probe.current?.state).toMatchObject({ castQuestionId: 'q2', castError: 'validation.required' })
  })

  it('a cast of one answered question that is not confirmed holds only that question, and retries it alone', async () => {
    sdk.statuses = ['ONGOING', 'ONGOING', 'CANCELED']
    await renderFlow()
    act(() => sdk.watch?.({ '0': '0' }, { name: '0' }))
    sdk.vote.mockImplementationOnce(async () => {
      sdk.errors = {
        root: {
          vote: {
            type: 'vote',
            message: 'errors.vote_unconfirmed',
            code: 'outcome_unknown',
            error: undefined,
            failed: [],
          },
        },
      }
      return false
    })
    await act(async () => {
      await probe.current?.castGroup()
    })
    expect(probe.current?.state).toMatchObject({ castSet: ['q1'], castQuestionId: 'q1', uncertain: ['q1'] })
    expect(probe.current?.screen).toEqual({ kind: 'roomSet', set: [0, 1] })
    sdk.errors = {}
    await act(async () => {
      await probe.current?.castGroup()
    })
    expect(sdk.vote).toHaveBeenCalledTimes(2)
    expect(sdk.vote.mock.calls[1][1]).toEqual({ only: ['q1'] })
  })

  it('leaves out a min-0 multiple choice with nothing picked, as an abstention', async () => {
    sdk.statuses = ['ONGOING', 'ONGOING', 'ONGOING']
    sdk.q2MultiMin = 0
    await renderFlow()
    act(() => sdk.watch?.({ '0': '0' }, { name: '0' }))
    act(() => sdk.watch?.({ '1': [] }, { name: '1' }))
    await act(async () => {
      await probe.current?.castGroup()
    })
    expect(sdk.vote).toHaveBeenCalledTimes(1)
    expect(sdk.vote.mock.calls[0][0]).toEqual({ '0': '0' })
    expect(sdk.vote.mock.calls[0][1]).toEqual({ only: ['q1'] })
  })

  it('sends nothing when nothing is answered', async () => {
    await renderFlow()
    await act(async () => {
      await probe.current?.castGroup()
    })
    expect(sdk.vote).not.toHaveBeenCalled()
  })

  it('a question not open shows every question on one screen', async () => {
    sdk.statuses = ['RESULTS', 'ONGOING', 'ONGOING']
    await renderFlow()
    expect(probe.current?.screen).toEqual({ kind: 'roomAll' })
    expect(probe.current?.facts.allQuestions).toBe(true)
  })
})

describe('VoterFlowProvider, the SDK lists decide what the room sends', () => {
  beforeEach(() => {
    sdk.voterLayout = 'together'
    sdk.initialStatus = undefined
    sdk.checkVoted = []
  })

  it('an open question not voted is votable, and a stored failed vote is re-sent, both on the room', async () => {
    sdk.statuses = ['ONGOING', 'ONGOING', 'CANCELED']
    sdk.pendingVotes = { q2: true }
    sdk.voteStatus = { q2: 'failed' }
    await renderFlow()
    const questions = probe.current?.facts.room?.questions ?? []
    expect(questions.map((question) => question.action)).toEqual(['vote', 'resend', undefined])
    expect(probe.current?.screen).toEqual({ kind: 'roomSet', set: [0, 1] })
    act(() => sdk.watch?.({ '0': '0' }, { name: '0' }))
    act(() => sdk.watch?.({ '1': '1' }, { name: '1' }))
    await act(async () => {
      await probe.current?.castGroup()
    })
    expect(sdk.vote.mock.calls[0][1]).toEqual({ only: ['q1', 'q2'] })
  })

  it('a secret question waiting for its encryption keys stays on its screen, marked as waiting, not votable', async () => {
    sdk.statuses = ['ONGOING', 'ONGOING', 'CANCELED']
    sdk.awaitingKeys = ['q1']
    await renderFlow()
    const actions = probe.current?.facts.room?.questions.map((question) => question.action)
    expect(actions).toEqual(['awaitingKeys', 'vote', undefined])
    expect(probe.current?.screen).toEqual({ kind: 'roomSet', set: [0, 1] })
  })

  it('casts nothing while a secret question waits for its keys, from the walk or the set (no silent no-op)', async () => {
    sdk.statuses = ['ONGOING', 'ONGOING', 'CANCELED']
    sdk.awaitingKeys = ['q1']
    await renderFlow()
    act(() => sdk.watch?.({ '0': '0' }, { name: '0' }))
    await act(async () => {
      await probe.current?.castQuestion(0)
    })
    expect(probe.current?.state).toMatchObject({ castQuestionId: 'q1', castError: 'voter.room.awaiting_keys' })
    await act(async () => {
      await probe.current?.castGroup()
    })
    expect(sdk.vote).not.toHaveBeenCalled()
    expect(probe.current?.state).toMatchObject({ castQuestionId: 'q1', castError: 'voter.room.awaiting_keys' })
  })

  // The SDK drops the closed question from the cast, and the other one fails: the sentence goes on the failed one.
  it('puts the failure of a together cast on the question still to vote, not on one the SDK dropped', async () => {
    sdk.statuses = ['ONGOING', 'ONGOING', 'CANCELED']
    await renderFlow()
    act(() => sdk.watch?.({ '0': '0' }, { name: '0' }))
    act(() => sdk.watch?.({ '1': '1' }, { name: '1' }))
    sdk.vote.mockImplementationOnce(async () => {
      sdk.dropped = [{ questionId: 'q1', reason: 'closed' }]
      return false
    })
    sdk.errors = { root: { vote: { message: 'errors.vote_failed' } } }
    await act(async () => {
      await probe.current?.castGroup()
    })
    await waitFor(() =>
      expect(probe.current?.state).toMatchObject({ castQuestionId: 'q2', castError: 'errors.vote_failed' })
    )
  })

  it('a question being sent keeps its place while the vote runs, and not on a status left behind', async () => {
    sdk.statuses = ['RESULTS', 'ONGOING', 'ONGOING']
    sdk.voteStatus = { q2: 'submitting', q3: 'confirming' }
    sdk.voting = true
    const view = await renderFlow()
    const actions = () => probe.current?.facts.room?.questions.map((question) => question.action)
    expect(probe.current?.screen).toEqual({ kind: 'roomAll' })
    expect(actions()).toEqual([undefined, 'sending', 'sending'])
    sdk.voting = false
    view.reread()
    expect(actions()).toEqual([undefined, undefined, undefined])
  })
})
