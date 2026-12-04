import { act, render, waitFor } from '@testing-library/react'
import { AllProviders } from '~src/test-utils'
import { useVoterFlow, type VoterFlow } from './flow-context'
import { VoterFlowProvider } from './VoterFlowProvider'

// The SDK hooks the provider reads, stubbed: here only what `cast` does with a `vote()` that throws matters.
const sdk = vi.hoisted(() => ({
  vote: vi.fn(async (_values: Record<string, unknown>): Promise<string | false> => 'vote-1'),
  errors: {} as Record<string, unknown>,
  // The answers the SDK left out of the last cast (`droppedQuestions`), set by a test's `vote()`.
  dropped: [] as { questionId: string; reason?: string }[],
  // Both questions on chain by default, so the flow counts them answered and `cast` reaches `vote()`.
  voteStatus: { q1: 'confirmed', q2: 'confirmed' } as Record<string, string>,
  // The form's change listener (`useOwnedAnswers`): a test answers through it, as the voter's taps do.
  answer: undefined as undefined | ((values: Record<string, unknown>, info: { name?: string }) => void),
  status: 'ONGOING',
  hasVoted: false,
}))
vi.mock('@vocdoni/react-components', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vocdoni/react-components')>()
  // Built here: importing test-flow from this factory would import this mocked module again and never resolve.
  const election = {
    id: 'p1',
    title: { default: 'Assemblea' },
    description: { default: '' },
    startDate: '2026-06-01T00:00:00.000Z',
    endDate: '2099-12-01T19:00:00.000Z',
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
    watch: (listener: (values: Record<string, unknown>, info: { name?: string }) => void) => {
      sdk.answer = listener
      return { unsubscribe: () => undefined }
    },
    setValue: () => undefined,
    reset: () => undefined,
    trigger: async () => true,
    clearErrors: () => undefined,
    get formState() {
      return { errors: sdk.errors }
    },
  }
  // One value for every render, as the SDK's state is between changes.
  const state = {
    election,
    get status() {
      return sdk.status
    },
    connected: true,
    authToken: 'tok',
    check: async () => ({
      belongsToProcess: true,
      questions: election.questions.map((question) => ({
        questionId: question.id,
        canVote: true,
        hasVoted: false,
        hasSigned: false,
      })),
    }),
    clearVoter: () => undefined,
    voting: false,
    get voteStatus() {
      return sdk.voteStatus
    },
    pendingVotes: {},
    voterQuestions: election.questions.map((question) => ({ questionId: question.id, hasVoted: false })),
    get hasVoted() {
      return sdk.hasVoted
    },
    get isAbleToVote() {
      return !sdk.hasVoted
    },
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

describe('VoterFlowProvider cast', () => {
  afterEach(() => {
    sdk.errors = {}
    sdk.dropped = []
    sdk.voteStatus = { q1: 'confirmed', q2: 'confirmed' }
    sdk.status = 'ONGOING'
    sdk.hasVoted = false
  })

  // A classic vote paused as a whole has no room, so no rail and no Previous/Next: the voted view lists every question.
  it('the voted view of a vote paused as a whole, one per screen, shows every question at once', async () => {
    sdk.status = 'PAUSED'
    sdk.hasVoted = true
    render(
      <AllProviders>
        <VoterFlowProvider brand={{ branded: false, name: 'Ateneu' }}>
          <Probe />
        </VoterFlowProvider>
      </AllProviders>
    )
    await waitFor(() => expect(probe.current?.screen).toEqual({ kind: 'voted' }))
    expect(probe.current?.facts.room).toBeNull()
  })

  // The classic cast names the answers it landed, as a room cast does (R1); a failed one names none.
  it.each([
    ['lands every answer it sent', 'v1' as const, { '0': '1', '1': '0' }],
    ['lands nothing when vote() fails', false as const, {}],
  ])('a classic cast %s', async (_case, result, landed) => {
    sdk.voteStatus = {}
    sdk.vote.mockResolvedValueOnce(result)
    render(
      <AllProviders>
        <VoterFlowProvider brand={{ branded: false, name: 'Ateneu' }}>
          <Probe />
        </VoterFlowProvider>
      </AllProviders>
    )
    await waitFor(() => expect(probe.current).toBeDefined())
    act(() => {
      sdk.answer?.({ '0': '1' }, { name: '0' })
      sdk.answer?.({ '1': '0' }, { name: '1' })
    })
    await act(async () => {
      await probe.current?.cast()
    })
    expect(sdk.vote).toHaveBeenLastCalledWith({ '0': '1', '1': '0' })
    expect(probe.current?.state.landed).toEqual(landed)
  })

  // R18 on the classic cast: an answer the SDK dropped is never kept as landed.
  it('a classic cast does not land the answer the SDK dropped', async () => {
    sdk.voteStatus = {}
    let settle!: (result: string) => void
    sdk.vote.mockReturnValueOnce(new Promise((resolve) => (settle = resolve)))
    // A new element on every call: rerendering the same one would bail out and never re-read the SDK's state.
    const tree = () => (
      <AllProviders>
        <VoterFlowProvider brand={{ branded: false, name: 'Ateneu' }}>
          <Probe />
        </VoterFlowProvider>
      </AllProviders>
    )
    const view = render(tree())
    await waitFor(() => expect(probe.current).toBeDefined())
    act(() => {
      sdk.answer?.({ '0': '1' }, { name: '0' })
      sdk.answer?.({ '1': '0' }, { name: '1' })
    })
    let sending: Promise<void> | undefined
    await act(async () => {
      sending = probe.current?.cast()
    })
    // The SDK publishes its drops while the cast runs, before it resolves.
    sdk.dropped = [{ questionId: 'q2', reason: 'closed' }]
    sdk.voteStatus = { q1: 'confirmed' }
    await act(async () => view.rerender(tree()))
    await act(async () => {
      settle('v1')
      await sending
    })
    expect(probe.current?.state.landed).toEqual({ '0': '1' })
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
  // voter on review, so they can cast it again. A closed one waits on review for the room the next read brings (F11);
  // any other reason gets no room, so the cast ends on the voted view.
  it.each([
    { reason: 'paused', done: false, kind: 'review' },
    { reason: 'closed', done: true, kind: 'review' },
    { reason: 'zero_weight', done: true, kind: 'voted' },
    { reason: undefined, done: true, kind: 'voted' },
  ])(
    'after a cast that drops an answer ($reason), the screen is $kind (done: $done)',
    async ({ reason, done, kind }) => {
      sdk.vote.mockClear()
      sdk.vote.mockImplementationOnce(async () => {
        // The dropped question is not on chain: only the other one landed.
        sdk.voteStatus = { q1: 'confirmed' }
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
      // Its answer stays in the flow, so review still counts it answered once it is no longer locked.
      act(() => sdk.answer?.({ '1': '0' }, { name: '1' }))
      await act(async () => {
        await probe.current?.cast()
      })
      await waitFor(() => expect(probe.current?.dropped).toEqual([{ index: 1, reason }]))
      expect(probe.current?.state.castDone).toBe(done)
      expect(probe.current?.screen.kind).toBe(kind)
    }
  )

  it('a retry that fails before the SDK reports its drops does not show the voted view (gate F1)', async () => {
    sdk.vote.mockClear()
    sdk.vote.mockImplementationOnce(async () => {
      sdk.voteStatus = { q1: 'confirmed' }
      sdk.dropped = [{ questionId: 'q2', reason: 'zero_weight' }]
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
    act(() => sdk.answer?.({ '1': '0' }, { name: '1' }))
    await act(async () => {
      await probe.current?.cast()
    })
    await waitFor(() => expect(probe.current?.screen.kind).toBe('voted'))
    // The retry throws before the SDK republishes its drops, so `dropped` stays empty after `castStarted`.
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    sdk.vote.mockRejectedValueOnce(new Error('offline'))
    await act(async () => {
      await probe.current?.cast()
    })
    expect(probe.current?.state.castDone).toBe(false)
    expect(probe.current?.screen.kind).toBe('review')
    logged.mockRestore()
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
