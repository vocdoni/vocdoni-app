import userEvent from '@testing-library/user-event'
import { useBlocker, useOutletContext } from 'react-router'
import { createTestMemoryRouter, render, screen, TestRouterProvider, waitFor } from '~src/test-utils'
import { MemberbaseTabs, type MemberbaseTabsContext } from './index'

const membersQuery = vi.hoisted(() => ({ data: undefined as unknown }))
// Stands in for a member row with unsaved edits, which the router must ask about before it moves on
const edits = vi.hoisted(() => ({ unsaved: true }))
const groupsQuery = vi.hoisted(() => ({
  data: undefined as unknown,
  isLoading: false,
  error: null as Error | null,
}))

vi.mock('~components/Auth/useAuth', () => ({
  useAuth: () => ({ currentAddress: '0xabc' }),
}))

vi.mock('~src/queries/members', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/members')>()
  return {
    ...actual,
    useMembersCount: () => ({
      total: (membersQuery.data as { pagination?: { totalItems?: number } } | undefined)?.pagination?.totalItems,
    }),
  }
})

vi.mock('~src/queries/groups', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/groups')>()
  return {
    ...actual,
    useAllGroups: () => ({ data: groupsQuery.data, isLoading: groupsQuery.isLoading, error: groupsQuery.error }),
  }
})

const census = (id: string, title: string, membersCount: number) => ({
  id,
  title,
  description: '',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  censusIds: [],
  membersCount,
})

const autoGroup = { ...census('auto', 'Every member', 1234), isAutoGroup: true }

const renderTabs = (url = '/admin/memberbase/members/1') => {
  const router = createTestMemoryRouter([{ path: '*', element: <MemberbaseTabs /> }], { initialEntries: [url] })
  render(<TestRouterProvider router={router} />)
  return router
}

// The rail's rows load on their own: findBy* waits for them inside act().
describe('members rail', () => {
  beforeEach(() => {
    groupsQuery.data = { censuses: [census('c1', 'Board', 12), census('c2', 'Assembly', 40)], autoGroup }
    groupsQuery.isLoading = false
    groupsQuery.error = null
  })

  afterEach(() => {
    membersQuery.data = undefined
  })

  it('shows no tabs, the members list is the page', async () => {
    renderTabs()

    expect(await screen.findByRole('complementary', { name: 'Censuses and filters' })).toBeInTheDocument()
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
  })

  it('shows the exact, locale formatted memberbase size on All members', async () => {
    membersQuery.data = { members: [], pagination: { totalItems: 1234, lastPage: 124, currentPage: 1 } }
    renderTabs()

    expect(await screen.findByRole('button', { name: /All members/ })).toHaveTextContent('All members1,234')
  })

  it('shows an empty memberbase as zero', async () => {
    membersQuery.data = { members: [], pagination: { totalItems: 0, lastPage: 1, currentPage: 1 } }
    renderTabs()

    expect(await screen.findByRole('button', { name: /All members/ })).toHaveTextContent('All members0')
  })

  it('shows no count until the total is known', async () => {
    renderTabs()

    expect(await screen.findByRole('button', { name: /All members/ })).toHaveTextContent(/^All members$/)
  })

  it('lists each census with its member count, and not the auto group', async () => {
    renderTabs()

    expect(await screen.findByRole('button', { name: /Board/ })).toHaveTextContent('Board12')
    expect(screen.getByRole('button', { name: /Assembly/ })).toHaveTextContent('Assembly40')
    expect(screen.queryByRole('button', { name: /Every member/ })).not.toBeInTheDocument()
  })

  it('marks All members as pressed when no census is open', async () => {
    renderTabs()

    expect(await screen.findByRole('button', { name: /All members/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /Board/ })).toHaveAttribute('aria-pressed', 'false')
  })

  it('marks the census in the URL as pressed', async () => {
    renderTabs('/admin/memberbase/members/1?census=c2')

    expect(await screen.findByRole('button', { name: /Assembly/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /All members/ })).toHaveAttribute('aria-pressed', 'false')
  })

  it('opens a census in the URL on page 1, keeping the sort', async () => {
    const user = userEvent.setup()
    const router = renderTabs('/admin/memberbase/members/2?limit=50&sortBy=email&sortOrder=desc')

    await user.click(await screen.findByRole('button', { name: /Board/ }))

    expect(router.state.location.pathname).toBe('/admin/memberbase/members/1')
    expect(router.state.location.search).toBe('?sortBy=email&sortOrder=desc&census=c1')
  })

  it('goes back to all members by dropping the census param', async () => {
    const user = userEvent.setup()
    const router = renderTabs('/admin/memberbase/members/1?census=c1')

    await user.click(await screen.findByRole('button', { name: /All members/ }))

    expect(router.state.location.search).toBe('')
  })

  it('says so when there are no censuses yet', async () => {
    groupsQuery.data = { censuses: [], autoGroup }
    renderTabs()

    expect(await screen.findByText('You have no censuses yet. Select members to create one.')).toBeInTheDocument()
  })

  it('shows a load error instead of the census rows', async () => {
    groupsQuery.data = undefined
    groupsQuery.error = new Error('boom')
    renderTabs()

    expect(await screen.findByText('Could not load the censuses')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Board/ })).not.toBeInTheDocument()
  })
})

// A child page like the members list: it keeps the search and blocks navigation while it has unsaved edits
const SearchPage = () => {
  const { search, setSearch } = useOutletContext<MemberbaseTabsContext>()
  const blocker = useBlocker(edits.unsaved)

  return (
    <>
      <input aria-label='Search members' value={search} onChange={(e) => setSearch(e.target.value)} />
      {blocker.state === 'blocked' && <button onClick={() => blocker.reset()}>Keep editing</button>}
    </>
  )
}

describe('members rail search', () => {
  beforeEach(() => {
    groupsQuery.data = { censuses: [census('c1', 'Board', 12)], autoGroup }
    groupsQuery.isLoading = false
    groupsQuery.error = null
  })

  const renderSearchPage = () => {
    const router = createTestMemoryRouter(
      [
        {
          path: '/admin/memberbase',
          element: <MemberbaseTabs />,
          children: [{ path: 'members/:page?', element: <SearchPage /> }],
        },
      ],
      { initialEntries: ['/admin/memberbase/members/1'] }
    )
    render(<TestRouterProvider router={router} />)
    return router
  }

  it('keeps the search and the unsaved edits when a census change is cancelled', async () => {
    const user = userEvent.setup()
    edits.unsaved = true
    const router = renderSearchPage()

    await user.type(screen.getByRole('textbox', { name: 'Search members' }), 'ada')
    await user.click(await screen.findByRole('button', { name: /Board/ }))
    await user.click(await screen.findByRole('button', { name: 'Keep editing' }))

    expect(screen.getByRole('textbox', { name: 'Search members' })).toHaveValue('ada')
    expect(router.state.location.search).toBe('')
  })

  it('clears the search once a census is opened', async () => {
    const user = userEvent.setup()
    edits.unsaved = false
    const router = renderSearchPage()

    await user.type(screen.getByRole('textbox', { name: 'Search members' }), 'ada')
    await user.click(await screen.findByRole('button', { name: /Board/ }))

    await waitFor(() => expect(router.state.location.search).toBe('?census=c1'))
    expect(screen.getByRole('textbox', { name: 'Search members' })).toHaveValue('')
  })
})
