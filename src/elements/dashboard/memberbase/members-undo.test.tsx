import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createContext, type ReactNode, useContext } from 'react'
import { MemberbaseTabs } from '~components/Memberbase'
import { createTestMemoryRouter, render, TestRouterProvider } from '~src/test-utils'
import Members from './members'

// The undo flow from the members list of an import, through the real routes. The toast is real too: a toast that
// throws renders above the router and blanks the app
vi.unmock('~components/Toast')

const IMPORT_ID = 'imp1'
const members = [
  { id: 'm1', name: 'Ada', surname: 'Lovelace', email: 'ada@example.test', memberNumber: '1', importId: IMPORT_ID },
  { id: 'm2', name: 'Alan', surname: 'Turing', email: 'alan@example.test', memberNumber: '2', importId: IMPORT_ID },
]

const fake = vi.hoisted(() => ({
  reverted: false,
  bearedFetch: vi.fn(),
}))

vi.mock('~components/Auth/useAuth', () => ({
  useAuth: () => ({ bearedFetch: fake.bearedFetch, currentAddress: '0xorg' }),
}))

vi.mock('@vocdoni/react-components', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vocdoni/react-components')>()
  const PaginationContext = createContext<unknown>(null)
  return {
    ...actual,
    useOrganization: () => ({ organization: { address: '0xorg' } }),
    RoutedPaginationProvider: ({ children, pagination }: { children: ReactNode; pagination: unknown }) => (
      <PaginationContext.Provider value={pagination}>{children}</PaginationContext.Provider>
    ),
    useRoutedPagination: () => ({ page: 1, pagination: useContext(PaginationContext), setPage: () => undefined }),
    RoutedPagination: () => null,
  }
})

const page = (key: string, items: unknown[]) => ({
  [key]: items,
  pagination: { totalItems: items.length, currentPage: 1, lastPage: 1, previousPage: null, nextPage: null },
})

const importRecord = () => ({
  id: IMPORT_ID,
  jobId: 'job-import',
  status: fake.reverted ? 'reverted' : 'completed',
  source: { name: 'socis.csv' },
  labels: [],
  total: 2,
  added: 2,
  updated: 0,
  unchanged: 0,
  review: 0,
  createdAt: new Date().toISOString(),
  completedAt: new Date().toISOString(),
  ...(fake.reverted
    ? { revertedAt: new Date().toISOString(), revertJobId: 'job-revert' }
    : { revertibleUntil: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString() }),
})

// Routes are matched in order: the revert URL also contains the import's path
const respond = (url: string, init?: RequestInit) => {
  const current = fake.reverted ? [] : members
  if (init?.method === 'POST' && url.endsWith('/revert')) return { jobId: 'job-revert' }
  if (url.includes('jobs/job-revert')) {
    fake.reverted = true
    return { jobId: 'job-revert', type: 'revert', status: 'completed', result: { removed: 2, restored: 0 } }
  }
  if (url.includes(`/members/imports/${IMPORT_ID}`)) return importRecord()
  if (url.includes('/members/summary')) {
    return {
      total: current.length,
      matching: current.length,
      conditions: { noEmail: 0, noPhone: 0, noContact: 0, invalidEmail: 0, minor: 0, under30: 0 },
      labels: {},
    }
  }
  if (url.includes('/members/review')) return page('items', [])
  if (url.includes('/groups')) {
    const autoGroup = { id: 'auto', title: 'All', description: '', createdAt: '', updatedAt: '', censusIds: [] }
    return page('groups', [{ ...autoGroup, isAutoGroup: true, membersCount: current.length }])
  }
  if (url.includes('/labels')) return { labels: [], max: 10 }
  if (url.includes('/members')) return page('members', current)
  return null
}

describe('undoing an import from its members list', () => {
  beforeEach(() => {
    fake.reverted = false
    fake.bearedFetch.mockReset()
    fake.bearedFetch.mockImplementation(async (url: string, init?: RequestInit) => respond(url, init))
  })

  it('leaves the import view and shows the empty list, without a route error', async () => {
    const router = createTestMemoryRouter(
      [
        {
          path: '/admin/memberbase',
          element: <MemberbaseTabs />,
          errorElement: <p>ROUTE ERROR</p>,
          children: [{ path: 'members/:page?', element: <Members /> }],
        },
      ],
      { initialEntries: [`/admin/memberbase/members/1?import=${IMPORT_ID}`] }
    )
    render(<TestRouterProvider router={router} />)

    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Undo this import' }))
    await user.click(await screen.findByRole('button', { name: 'Yes, undo it' }))

    await waitFor(() => expect(router.state.location.search).toBe(''))
    expect(await screen.findByText('You have no members yet')).toBeInTheDocument()
    expect(screen.getByText('Import undone.')).toBeInTheDocument()
    expect(screen.queryByText('ROUTE ERROR')).not.toBeInTheDocument()
  })
})
