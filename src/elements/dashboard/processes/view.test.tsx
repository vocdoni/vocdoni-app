import { render, screen } from '~src/test-utils'
import { resetReactProvidersMock, setReactProvidersMock } from '~src/test-utils-react-providers-mock'
import { createElection, createQuestion, createResults } from '~components/Process/VotingReportPdf/__fixtures__'
import DashboardProcessViewElement, {
  calcRefetchInterval,
  calcResultsRefetchInterval,
  makeRefetchInterval,
} from './view'

const election = { id: 'process-1', orgAddress: '0xabc' }

vi.mock('@vocdoni/react-components', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vocdoni/react-components')>()
  const { getReactProvidersMock } = await import('~src/test-utils-react-providers-mock')

  return {
    ...actual,
    ...getReactProvidersMock(),
  }
})

vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router')>()

  return {
    ...actual,
    useLoaderData: () => election,
    useNavigate: () => vi.fn(),
  }
})

vi.mock('~components/Process/Dashboard/ProcessView', () => ({
  __esModule: true,
  ProcessView: () => <div>Dashboard process view</div>,
}))

describe('DashboardProcessViewElement', () => {
  beforeEach(() => {
    resetReactProvidersMock()
  })

  // The sidebar turnout is processVoteCount(results) over election.census.size, so both reads
  // have to poll or an admin watching votes come in sees a frozen count.
  it('polls both the process and its results so the turnout stays live', () => {
    const electionProviderProps: Record<string, any>[] = []

    setReactProvidersMock({
      useOrganization: () => ({ organization: { address: '0xabc' } }),
      ElectionProvider: (props: any) => {
        electionProviderProps.push(props)
        return props.children
      },
    })

    render(<DashboardProcessViewElement />)

    expect(screen.getByText('Dashboard process view')).toBeInTheDocument()
    expect(electionProviderProps).toHaveLength(1)
    expect(electionProviderProps[0].queryOptions).toMatchObject({
      refetchInterval: makeRefetchInterval,
      refetchOnWindowFocus: 'always',
    })
    const { refetchInterval, refetchOnWindowFocus } = electionProviderProps[0].resultsQueryOptions
    expect(refetchOnWindowFocus).toBe('always')
    expect(refetchInterval({ state: { data: undefined } })).toBe(30_000)
  })
})

// The fixture vote ends at 2026-01-02T10:00:00Z.
describe('the polls around the end of the vote', () => {
  const at = (time: string) => new Date(`2026-01-02T${time}Z`)
  const final = { voteCount: 10, finalResults: true, results: [['7', '3']] }
  const open = createElection({ questions: [createQuestion({ status: 'ONGOING' })] })
  const counted = createElection({ questions: [createQuestion({ status: 'ENDED', results: final })] })
  const live = createResults({ questions: [{ questionId: 'question-1', finalResults: false }] })

  it('reads the process a few seconds after its scheduled end, not a whole poll later', () => {
    expect(calcRefetchInterval(open, at('09:00:00'))).toBe(30_000)
    expect(calcRefetchInterval(open, at('09:59:50'))).toBe(15_000)
  })

  it('reads both every 5 s until the results are final, then at the usual pace', () => {
    expect(calcRefetchInterval(open, at('10:00:05'))).toBe(5_000)
    expect(calcResultsRefetchInterval(live, open, at('10:00:05'))).toBe(5_000)
    expect(calcRefetchInterval(counted, at('10:00:20'))).toBe(30_000)
    // The process poll can see the final tally first: the results one keeps going until it holds it too.
    expect(calcResultsRefetchInterval(live, counted, at('10:00:20'))).toBe(5_000)
    expect(calcResultsRefetchInterval(createResults(), counted, at('10:00:25'))).toBe(30_000)
  })

  it('does so from the moment it is ended by hand, before its schedule', () => {
    const ended = createElection({ questions: [createQuestion({ status: 'ENDED' })] })
    expect(calcRefetchInterval(ended, at('08:00:00'))).toBe(5_000)
  })

  it('slows down for a tally that takes far too long, and never stops', () => {
    expect(calcRefetchInterval(open, at('10:14:00'))).toBe(5_000)
    expect(calcRefetchInterval(open, at('10:16:00'))).toBe(30_000)
    expect(calcResultsRefetchInterval(live, open, at('10:16:00'))).toBe(30_000)
  })

  it('keeps the usual pace when nothing is left to count', () => {
    const canceled = createElection({ questions: [createQuestion({ status: 'CANCELED' })] })
    expect(calcRefetchInterval(canceled, at('10:00:05'))).toBe(30_000)
    expect(calcResultsRefetchInterval(live, open, at('09:00:00'))).toBe(30_000)
  })
})
