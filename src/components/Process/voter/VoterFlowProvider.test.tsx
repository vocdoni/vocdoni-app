import { act, render, waitFor } from '@testing-library/react'
import { AllProviders, createTestQueryClient } from '~src/test-utils'
import { useVoterFlow, type VoterFlow } from './flow-context'
import { VoterFlowProvider, VoterServerNow } from './VoterFlowProvider'
import { voterCheckKey } from './use-voter-check'

// The SDK hooks the provider reads, stubbed: here only what `cast` does with a `vote()` that throws matters.
const sdk = vi.hoisted(() => ({
  vote: vi.fn(async (_values: Record<string, unknown>): Promise<string | false> => 'vote-1'),
  errors: {} as Record<string, unknown>,
  // The answers the SDK left out of the last cast (`droppedQuestions`), set by a test's `vote()`.
  dropped: [] as { questionId: string; reason?: string }[],
  // The check's questions when a test sets them; the default answer otherwise.
  checkQuestions: undefined as Record<string, unknown>[] | undefined,
  // Null once the voter's session is gone: the check query is then disabled and its data goes with it.
  authToken: 'tok' as string | null,
  // The process the flow is on: 'p1' unless a test switches to another one.
  processId: 'p1',
  // The process's end, read by the schedule and the latch's key: a test moves it to repair the date.
  endDate: '2099-12-01T19:00:00.000Z',
}))
vi.mock('@vocdoni/react-components', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vocdoni/react-components')>()
  // Built here: importing test-flow from this factory would import this mocked module again and never resolve.
  const election = {
    id: 'p1',
    title: { default: 'Assemblea' },
    description: { default: '' },
    startDate: '2026-06-01T00:00:00.000Z',
    get endDate() {
      return sdk.endDate
    },
    census: { authFields: ['memberNumber'], twoFaFields: [], weighted: false, anonymous: false },
    questions: [1, 2].map((n) => ({
      id: `q${n}`,
      title: { default: `Question ${n}` },
      choices: [
        { title: { default: 'Yes' }, value: 0 },
        { title: { default: 'No' }, value: 1 },
      ],
      type: 'singlechoice',
      status: 'ONGOING',
    })),
  }
  const fmethods = {
    watch: () => ({ unsubscribe: () => undefined }),
    setValue: () => undefined,
    reset: () => undefined,
    trigger: async () => true,
    clearErrors: () => undefined,
    get formState() {
      return { errors: sdk.errors }
    },
  }
  // Another process, with the same questions, for a test that switches to it.
  const other = { ...election, id: 'p2' }
  // One value for every render, as the SDK's state is between changes.
  const state = {
    get election() {
      return sdk.processId === 'p2' ? other : election
    },
    status: 'ONGOING',
    connected: true,
    get authToken() {
      return sdk.authToken
    },
    check: async () => ({
      belongsToProcess: true,
      questions:
        sdk.checkQuestions ??
        election.questions.map((question) => ({
          questionId: question.id,
          canVote: true,
          hasVoted: false,
          hasSigned: false,
        })),
    }),
    clearVoter: () => undefined,
    voting: false,
    // Both questions are on chain, so the flow counts them answered and `cast` reaches `vote()`.
    voteStatus: { q1: 'confirmed', q2: 'confirmed' },
    pendingVotes: {},
    voterQuestions: election.questions.map((question) => ({ questionId: question.id, hasVoted: false })),
    hasVoted: false,
    isAbleToVote: true,
    get droppedQuestions() {
      return sdk.dropped
    },
    voteIds: {},
    weight: null,
  }
  const form = { fmethods, vote: (values: Record<string, unknown>) => sdk.vote(values) }
  return {
    ...actual,
    useElection: () => state,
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

describe('VoterFlowProvider end by the check', () => {
  // A device clock an hour behind the server's: not trusted, so the vote's end is only read from the check.
  const BEHIND_MS = 60 * 60_000
  const closed = [
    { questionId: 'q1', canVote: false, hasVoted: false, hasSigned: false, votableNow: false, reason: 'closed' },
    { questionId: 'q2', canVote: false, hasVoted: false, hasSigned: false, votableNow: false, reason: 'closed' },
  ]
  // One client for every render: a rerender must keep the cached check, as the app's own provider does.
  const queryClient = createTestQueryClient()
  const tree = (serverNow: number) => (
    <AllProviders queryClient={queryClient}>
      <VoterServerNow.Provider value={serverNow}>
        <VoterFlowProvider brand={{ branded: false, name: 'Ateneu' }}>
          <Probe />
        </VoterFlowProvider>
      </VoterServerNow.Provider>
    </AllProviders>
  )

  afterEach(() => {
    sdk.checkQuestions = undefined
    sdk.authToken = 'tok'
    sdk.processId = 'p1'
    sdk.endDate = '2099-12-01T19:00:00.000Z'
    queryClient.clear()
  })

  it('the check reads the vote over when every question is closed, whatever the device clock says', async () => {
    sdk.checkQuestions = closed
    render(tree(Date.now() + BEHIND_MS))
    await waitFor(() => expect(probe.current?.facts.endedBySchedule).toBe(true))
  })

  it('keeps the end the check read after its data goes (a lost session), for this process', async () => {
    sdk.checkQuestions = closed
    const { rerender } = render(tree(Date.now() + BEHIND_MS))
    await waitFor(() => expect(probe.current?.facts.endedBySchedule).toBe(true))
    sdk.authToken = null
    rerender(tree(Date.now() + BEHIND_MS))
    // The check's data is gone: no answer, so nothing it reads is left.
    await waitFor(() => expect(probe.current?.facts.membership).toBe('pending'))
    expect(probe.current?.facts.endedBySchedule).toBe(true)
  })

  it('releases the end when the check answers votable again (a repaired end date)', async () => {
    sdk.checkQuestions = closed
    render(tree(Date.now() + BEHIND_MS))
    await waitFor(() => expect(probe.current?.facts.endedBySchedule).toBe(true))
    sdk.checkQuestions = closed.map((question) => ({
      questionId: question.questionId,
      canVote: true,
      hasVoted: false,
      hasSigned: false,
      votableNow: true,
    }))
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: voterCheckKey('p1') })
    })
    await waitFor(() => expect(probe.current?.facts.endedBySchedule).toBe(false))
  })

  it('reopens the vote when the end date moves later, without the check asked by hand', async () => {
    // The end the check read as closed is in the past; the trusted clock lets the schedule end the vote too.
    sdk.endDate = new Date(Date.now() - BEHIND_MS).toISOString()
    sdk.checkQuestions = closed
    const { rerender } = render(tree(Date.now()))
    await waitFor(() => expect(probe.current?.facts.membership).toBe('ok'))
    await waitFor(() => expect(probe.current?.facts.endedBySchedule).toBe(true))
    sdk.endDate = new Date(Date.now() + BEHIND_MS).toISOString()
    sdk.checkQuestions = closed.map((question) => ({
      questionId: question.questionId,
      canVote: true,
      hasVoted: false,
      hasSigned: false,
      votableNow: true,
    }))
    rerender(tree(Date.now()))
    await waitFor(() => expect(probe.current?.facts.endedBySchedule).toBe(false))
  })

  it('keeps the end when the check answers but no question is votable', async () => {
    sdk.checkQuestions = closed
    const { rerender } = render(tree(Date.now() + BEHIND_MS))
    await waitFor(() => expect(probe.current?.facts.endedBySchedule).toBe(true))
    sdk.checkQuestions = closed.map((question) => ({
      questionId: question.questionId,
      canVote: false,
      hasVoted: false,
      hasSigned: false,
      votableNow: false,
      reason: 'not_eligible',
    }))
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: voterCheckKey('p1') })
    })
    rerender(tree(Date.now() + BEHIND_MS))
    expect(probe.current?.facts.endedBySchedule).toBe(true)
  })

  it('does not carry the end into another process', async () => {
    sdk.checkQuestions = closed
    const { rerender } = render(tree(Date.now() + BEHIND_MS))
    await waitFor(() => expect(probe.current?.facts.endedBySchedule).toBe(true))
    sdk.processId = 'p2'
    sdk.checkQuestions = undefined
    rerender(tree(Date.now() + BEHIND_MS))
    await waitFor(() => expect(probe.current?.facts.membership).toBe('ok'))
    expect(probe.current?.facts.endedBySchedule).toBe(false)
  })
})

describe('VoterFlowProvider cast', () => {
  afterEach(() => {
    sdk.errors = {}
    sdk.dropped = []
    sdk.checkQuestions = undefined
  })

  it('drops the outcome of a cast that settles after the voter signed out, so the next voter gets no receipt', async () => {
    sdk.vote.mockClear()
    let settle!: (result: string | false) => void
    sdk.vote.mockReturnValueOnce(new Promise((resolve) => (settle = resolve)))
    render(
      <AllProviders>
        <VoterFlowProvider brand={{ branded: false, name: 'Ateneu' }}>
          <Probe />
        </VoterFlowProvider>
      </AllProviders>
    )
    await waitFor(() => expect(probe.current).toBeDefined())
    let sending: Promise<void> | undefined
    await act(async () => {
      sending = probe.current?.cast()
    })
    expect(sdk.vote).toHaveBeenCalledTimes(1)
    act(() => probe.current?.signOut())
    await act(async () => {
      settle('vote-1')
      await sending
    })
    expect(probe.current?.state.castDone).toBe(false)
    expect(probe.current?.casting).toBe(false)
  })

  // The SDK drops an answer its check reads as not votable now; the rest is cast. A question that may reopen keeps the
  // voter on review, so they can cast it again; any other reason ends on the receipt, as before.
  it.each([
    { reason: 'paused', screen: 'review' },
    { reason: 'closed', screen: 'receipt' },
    { reason: 'zero_weight', screen: 'receipt' },
    { reason: undefined, screen: 'receipt' },
  ])('after a cast that drops an answer ($reason), the screen is $screen', async ({ reason, screen }) => {
    sdk.vote.mockClear()
    sdk.vote.mockImplementationOnce(async () => {
      sdk.dropped = [{ questionId: 'q2', reason }]
      return 'v1'
    })
    render(
      <AllProviders>
        <VoterFlowProvider brand={{ branded: false, name: 'Ateneu' }}>
          <Probe />
        </VoterFlowProvider>
      </AllProviders>
    )
    await waitFor(() => expect(probe.current).toBeDefined())
    act(() => probe.current?.start())
    await act(async () => {
      await probe.current?.cast()
    })
    await waitFor(() => expect(probe.current?.dropped).toEqual([{ index: 1, reason }]))
    expect(probe.current?.state.castDone).toBe(screen === 'receipt')
    expect(probe.current?.screen.kind).toBe(screen)
  })

  it('reports an exception from vote() on review instead of leaving it unhandled (gate F14)', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    sdk.vote.mockRejectedValueOnce(new Error('boom'))
    render(
      <AllProviders>
        <VoterFlowProvider brand={{ branded: false, name: 'Ateneu' }}>
          <Probe />
        </VoterFlowProvider>
      </AllProviders>
    )
    await waitFor(() => expect(probe.current).toBeDefined())
    await act(async () => {
      await probe.current?.cast()
    })
    expect(sdk.vote).toHaveBeenCalledTimes(1)
    // An empty message: review shows the SDK's own generic sentence.
    expect(probe.current?.state.castError).toBe('')
    expect(probe.current?.casting).toBe(false)
    expect(logged).toHaveBeenCalledWith('Voter cast failed:', expect.any(Error))
    logged.mockRestore()
  })

  // The SDK refuses a cast over eligibility before it signs anything: the form says so, and it is not a failed cast.
  it('a stale form is not a failed cast: no late or unknown outcome, its sentence is kept (SDK 4.3)', async () => {
    sdk.vote.mockResolvedValueOnce(false)
    sdk.errors = { root: { vote: { message: 'errors.vote_eligibility_changed' } } }
    render(
      <AllProviders>
        <VoterFlowProvider brand={{ branded: false, name: 'Ateneu' }}>
          <Probe />
        </VoterFlowProvider>
      </AllProviders>
    )
    await waitFor(() => expect(probe.current).toBeDefined())
    await act(async () => {
      await probe.current?.cast()
    })
    expect(probe.current?.state).toMatchObject({
      castError: 'errors.vote_eligibility_changed',
      castUnconfirmed: false,
      castFailedAt: null,
    })
  })

  it('no question left to this voter: the cast shows no failed sentence, the check decides (SDK 4.3)', async () => {
    sdk.vote.mockResolvedValueOnce(false)
    sdk.errors = { root: { vote: { message: 'errors.vote_ineligible_questions' } } }
    render(
      <AllProviders>
        <VoterFlowProvider brand={{ branded: false, name: 'Ateneu' }}>
          <Probe />
        </VoterFlowProvider>
      </AllProviders>
    )
    await waitFor(() => expect(probe.current).toBeDefined())
    await act(async () => {
      await probe.current?.cast()
    })
    expect(probe.current?.state).toMatchObject({ castError: null, castDone: false })
  })
})
