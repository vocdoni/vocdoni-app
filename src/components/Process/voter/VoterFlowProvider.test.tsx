import { act, render, waitFor } from '@testing-library/react'
import { AllProviders } from '~src/test-utils'
import { useVoterFlow, type VoterFlow } from './flow-context'
import { VoterFlowProvider } from './VoterFlowProvider'

// The SDK hooks the provider reads, stubbed: a vote that did not start paused, both questions open.
const sdk = vi.hoisted(() => ({
  vote: vi.fn(
    async (_values: Record<string, unknown>, _options?: { only?: string[] }): Promise<string | false> => 'vote-1'
  ),
  errors: {} as Record<string, unknown>,
  // The answers the SDK left out of the last cast (`droppedQuestions`), set by a test's `vote()`.
  dropped: [] as { questionId: string; reason?: string }[],
  // Both questions on chain by default: nothing is left to vote.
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
  const form = {
    fmethods,
    vote: (values: Record<string, unknown>, options?: { only?: string[] }) => sdk.vote(values, options),
  }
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

const tree = () => (
  <AllProviders>
    <VoterFlowProvider brand={{ branded: false, name: 'Ateneu' }}>
      <Probe />
    </VoterFlowProvider>
  </AllProviders>
)
const renderFlow = async () => {
  const view = render(tree())
  await waitFor(() => expect(probe.current?.facts.membership).toBe('ok'))
  return view
}

describe('VoterFlowProvider, a vote that did not start paused', () => {
  beforeEach(() => {
    sdk.vote.mockClear()
    sdk.voteStatus = {}
  })
  afterEach(() => {
    sdk.errors = {}
    sdk.dropped = []
    sdk.voteStatus = { q1: 'confirmed', q2: 'confirmed' }
    sdk.status = 'ONGOING'
    sdk.hasVoted = false
  })

  it('walks its questions one per screen, from the first', async () => {
    await renderFlow()
    await waitFor(() => expect(probe.current?.screen).toEqual({ kind: 'question', index: 0, votable: true }))
    expect(probe.current?.walk).toEqual([0, 1])
  })

  it('casts each question alone and moves on to the next', async () => {
    await renderFlow()
    act(() => sdk.answer?.({ '0': '1' }, { name: '0' }))
    // The SDK's relay confirms the question it sent.
    sdk.vote.mockImplementationOnce(async () => {
      sdk.voteStatus = { q1: 'confirmed' }
      return 'vote-1'
    })
    await act(async () => {
      await probe.current?.castQuestion(0)
    })
    expect(sdk.vote.mock.calls[0]).toEqual([{ '0': '1' }, { only: ['q1'] }])
    expect(probe.current?.state.landed).toEqual({ '0': '1' })
    expect(probe.current?.screen).toEqual({ kind: 'question', index: 1, votable: true })
  })

  it('a vote paused as a whole with every question cast lands on the summary', async () => {
    sdk.status = 'PAUSED'
    sdk.hasVoted = true
    sdk.voteStatus = { q1: 'confirmed', q2: 'confirmed' }
    await renderFlow()
    await waitFor(() => expect(probe.current?.screen).toEqual({ kind: 'summary' }))
  })

  it('an answer the SDK dropped is not landed: the voter stays on the question, with the drop named', async () => {
    let land: (value: string) => void = () => undefined
    sdk.vote.mockImplementationOnce(() => new Promise<string>((resolve) => (land = resolve)))
    const { rerender } = await renderFlow()
    act(() => sdk.answer?.({ '0': '1' }, { name: '0' }))
    let cast: Promise<void> | undefined
    act(() => {
      cast = probe.current?.castQuestion(0)
    })
    // The SDK publishes the drop during the cast, before `vote()` returns another question's vote id.
    sdk.dropped = [{ questionId: 'q1', reason: 'paused' }]
    rerender(tree())
    await act(async () => {
      land('v2')
      await cast
    })
    expect(probe.current?.state.landed).toEqual({})
    await waitFor(() => expect(probe.current?.dropped).toEqual([{ index: 0, reason: 'paused' }]))
    expect(probe.current?.screen).toEqual({ kind: 'question', index: 0, votable: true })
  })

  it('reports an exception from vote() on the question instead of leaving it unhandled', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    sdk.vote.mockRejectedValueOnce(new Error('boom'))
    await renderFlow()
    act(() => sdk.answer?.({ '0': '1' }, { name: '0' }))
    await act(async () => {
      await probe.current?.castQuestion(0)
    })
    expect(sdk.vote).toHaveBeenCalledTimes(1)
    // An empty message: the question shows the SDK's own generic sentence.
    expect(probe.current?.state).toMatchObject({ castError: '', castQuestionId: 'q1' })
    expect(probe.current?.casting).toBe(false)
    expect(logged).toHaveBeenCalledWith('Voter cast failed:', expect.any(Error))
    logged.mockRestore()
  })

  it('drops the outcome of a cast that settles after the voter signed out, so the next voter gets no receipt', async () => {
    let land: (value: string) => void = () => undefined
    sdk.vote.mockImplementationOnce(() => new Promise<string>((resolve) => (land = resolve)))
    await renderFlow()
    act(() => sdk.answer?.({ '0': '1' }, { name: '0' }))
    let cast: Promise<void> | undefined
    act(() => {
      cast = probe.current?.castQuestion(0)
    })
    act(() => probe.current?.signOut())
    await act(async () => {
      land('v1')
      await cast
    })
    expect(probe.current?.state).toMatchObject({ landed: {}, castDone: false, justCast: false })
  })
})
