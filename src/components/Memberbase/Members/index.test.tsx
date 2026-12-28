import { createContext, useContext } from 'react'
import userEvent from '@testing-library/user-event'
import {
  act,
  cleanup,
  createTestMemoryRouter,
  fireEvent,
  render,
  screen,
  TestRouterProvider,
  waitFor,
  within,
} from '~src/test-utils'
import { resetReactProvidersMock, setReactProvidersMock } from '~src/test-utils-react-providers-mock'
import { generatePath } from 'react-router'
import { Routes } from '~routes'
import type { Group } from '~src/queries/groups'
import type { ImportRecord } from '~src/queries/member-imports'
import type { MemberFilter } from '~src/queries/members'
import type { MemberLabel } from '~src/queries/labels'
import { TableProvider } from '../TableProvider'
import MembersTable from './index'
import { clearMemberDraft, markMemberDraftBought, saveMemberDraft } from './memberDraft'

const outletContext = vi.hoisted(() => ({ debouncedSearch: '' }))
// jsdom does not tell a mounted table about a breakpoint change, so a test flips the layout here.
const breakpoint = vi.hoisted(() => ({ cards: null as boolean | null }))
const membersCount = vi.hoisted(() => ({ total: 0 }))
const setSearchMock = vi.hoisted(() => vi.fn())
// A held save: the mutation stays pending until the test resolves it through its onSuccess
const editState = vi.hoisted(() => ({ isPending: false }))
const editMutate = vi.hoisted(() => vi.fn())
const invalidateMembers = vi.hoisted(() => vi.fn(() => Promise.resolve([])))
const labelsState = vi.hoisted(() => ({ labels: [] as MemberLabel[] }))
const refetchList = vi.hoisted(() => vi.fn((): Promise<unknown> => Promise.resolve([])))
const addMutate = vi.hoisted(() => vi.fn())
// The filter's count and the ids a select-all resolves to, which may span several pages
const matchState = vi.hoisted(() => ({ matching: undefined as number | undefined, ids: [] as string[] }))
const deleteMutateAsync = vi.hoisted(() => vi.fn())
const resolveIds = vi.hoisted(() => vi.fn())
const createGroupMutateAsync = vi.hoisted(() => vi.fn(() => Promise.resolve({ id: 'g-new', membersCount: 30 })))
// The toast action of a refused add: choosing it keeps the member, then leaves the page, as the real action does
const buy = vi.hoisted(() => ({ leave: undefined as undefined | (() => void) }))

vi.mock('~components/Pricing/useBuyRoomAction', () => ({
  useBuyRoomAction: () => (_error: unknown, onBuy?: (target: unknown) => void) => ({
    label: 'Add voter places',
    onClick: () => {
      onBuy?.({ processId: '6650f0c0c0c0c0c0c0c0c0c0', censusSize: 700, dueCents: 2000 })
      buy.leave?.()
    },
  }),
}))

vi.mock('~components/ui/useTableAsCards', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~components/ui/useTableAsCards')>()
  return {
    ...actual,
    // The real hook always runs, so the hook order holds when a test overrides the layout
    useTableAsCards: () => {
      const isCards = actual.useTableAsCards()
      return breakpoint.cards ?? isCards
    },
  }
})

// MembersTable mounts filters, drawers and the delete modal that hit member/group
// queries on render; stub them so the test stays focused on the breakpoint swap.
const auth = vi.hoisted(() => ({ currentAddress: undefined as string | undefined }))
vi.mock('~components/Auth/useAuth', () => ({
  useAuth: () => ({ bearedFetch: vi.fn().mockResolvedValue(null), currentAddress: auth.currentAddress }),
}))

vi.mock('~src/queries/members', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/members')>()
  return {
    ...actual,
    useMembersCount: () => ({ total: membersCount.total, isFetching: false }),
    useMembersSummary: () => ({ data: { total: membersCount.total, matching: matchState.matching } }),
    useResolveMemberIds: (filter: MemberFilter, enabled: boolean) => {
      resolveIds(filter, enabled)
      return {
        data: enabled ? { ids: matchState.ids, complete: true } : undefined,
        isFetching: false,
        isError: false,
        refetch: vi.fn(),
      }
    },
    useDeleteMembers: () => ({ mutate: vi.fn(), mutateAsync: deleteMutateAsync, isPending: false }),
    useEditMember: () => ({ mutate: editMutate, isPending: editState.isPending }),
    useInvalidateMembers: () => invalidateMembers,
    useRefetchMemberList: () => refetchList,
    useAddMembers: () => ({ mutate: addMutate, isPending: false }),
  }
})

// The page buttons read react-components' own pagination context, which the shared provider
// mocks don't feed; the range summary under test only needs `useRoutedPagination`.
vi.mock('@vocdoni/react-components', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vocdoni/react-components')>()
  const { getReactProvidersMock } = await import('~src/test-utils-react-providers-mock')
  return { ...actual, ...getReactProvidersMock(), RoutedPagination: () => null }
})

vi.mock('~src/queries/labels', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/labels')>()
  return { ...actual, useLabels: () => ({ data: { labels: labelsState.labels, max: 10 } }) }
})

vi.mock('~src/queries/groups', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/groups')>()
  return {
    ...actual,
    useGroups: () => ({ data: [], isLoading: false, isFetched: true, error: null }),
    useCreateGroup: () => ({ mutate: vi.fn(), mutateAsync: createGroupMutateAsync, isPending: false }),
    useAllGroups: () => ({ data: { censuses: groupsState.censuses, autoGroup: groupsState.autoGroup } }),
    useGroup: () => ({ data: groupsState.detail }),
    useUpdateGroup: () => ({ mutate: groupUpdate.mutate, mutateAsync: groupUpdate.mutateAsync, isPending: false }),
  }
})

// The import progress is orthogonal to the list layout.
const importProgress = vi.hoisted(() => vi.fn<(props: unknown) => null>(() => null))
vi.mock('../Import/ImportProgress', () => ({
  ImportProgress: (props: unknown) => importProgress(props),
}))
// The empty state reads whether the import is still running, from the same job the banner shows
const importJob = vi.hoisted(() => ({ pending: false }))
vi.mock('../Import/useImportJob', () => ({ useImportJob: () => importJob }))
// The undo of the import the list shows: its record, and the state of its undo
const importUndo = vi.hoisted(() => ({ record: undefined as ImportRecord | undefined, state: { status: 'idle' } }))
vi.mock('~src/queries/member-imports', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~src/queries/member-imports')>()),
  useImportRecord: () => ({ data: importUndo.record }),
}))
vi.mock('../Import/useRevertJob', () => ({ useRevertJob: () => ({ state: importUndo.state, start: vi.fn() }) }))

const navigateMock = vi.hoisted(() => vi.fn())
// The groups the census header, the selection bar and the add dialog read
const groupsState = vi.hoisted(() => ({
  censuses: [] as Group[],
  autoGroup: undefined as Group | undefined,
  detail: undefined as (Group & { memberIds?: string[] }) | undefined,
}))
const groupUpdate = vi.hoisted(() => ({ mutate: vi.fn(), mutateAsync: vi.fn() }))

const originalMatchMedia = window.matchMedia

// jsdom has no layout: this decides whether useBreakpointValue resolves the desktop table or the
// mobile cards. The global stub matches nothing, which is the mobile layout.
const setDesktop = (matches: boolean) =>
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => true,
    }),
  })

beforeEach(() => {
  // The list's count: the fixture rows are the whole memberbase, unless a test says otherwise
  setReactProvidersMock({ useRoutedPagination: () => ({ page: 1, pagination: { totalItems: members.length } }) })
})

afterEach(() => {
  importJob.pending = false
  Object.defineProperty(window, 'matchMedia', { writable: true, value: originalMatchMedia })
  groupsState.censuses = []
  groupsState.autoGroup = undefined
  groupsState.detail = undefined
  groupUpdate.mutate.mockReset()
  groupUpdate.mutateAsync.mockReset()
  labelsState.labels = []
})

vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router')>()
  return {
    ...actual,
    useNavigate: () => navigateMock,
    useOutletContext: () => ({
      search: '',
      setSearch: setSearchMock,
      submitSearch: vi.fn(),
      debouncedSearch: outletContext.debouncedSearch,
      jobId: null,
      setJobId: vi.fn(),
    }),
  }
})

const members = [
  { id: '1', name: 'Ada', surname: 'Lovelace', email: 'ada@example.test', phone: '600000000' },
  { id: '2', name: 'Alan', surname: 'Turing', email: 'alan@example.test', phone: '600000001' },
] as any

const census = (id: string, title: string, membersCount: number, isAutoGroup = false): Group => ({
  id,
  title,
  description: '',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  censusIds: [],
  membersCount,
  isAutoGroup,
})

const columns = [
  { id: 'name', label: 'First name', visible: true },
  { id: 'surname', label: 'Last name', visible: true },
  { id: 'email', label: 'Email', visible: true },
  { id: 'phone', label: 'Phone', visible: true },
  { id: 'memberNumber', label: 'Member number', visible: true },
  { id: 'weight', label: 'Voting power (Weight)', visible: true },
]

type TableState = { loading?: boolean; isFetching?: boolean; isPlaceholderData?: boolean }

// The rows come from a context, so a test can swap them with rerender and keep the router's state.
const RowsContext = createContext<any[]>(members)

const MembersRoute = ({ state, tableColumns }: { state: TableState; tableColumns: typeof columns }) => {
  const rows = useContext(RowsContext)

  return (
    <TableProvider data={rows} initialColumns={tableColumns} {...state}>
      <MembersTable />
    </TableProvider>
  )
}

// A data router, as the app has: MembersTable blocks navigation with useBlocker.
const renderMembers = (
  url = '/admin/memberbase/members/1',
  state: TableState = {},
  rows: any[] = members,
  tableColumns = columns
) => {
  const router = createTestMemoryRouter(
    [{ path: '*', element: <MembersRoute state={state} tableColumns={tableColumns} /> }],
    { initialEntries: [url] }
  )
  const view = render(
    <RowsContext.Provider value={rows}>
      <TestRouterProvider router={router} />
    </RowsContext.Provider>
  )

  return {
    ...view,
    router,
    setRows: (next: any[]) =>
      view.rerender(
        <RowsContext.Provider value={next}>
          <TestRouterProvider router={router} />
        </RowsContext.Provider>
      ),
  }
}

// The one way to add a member: the "Add members" menu, then its "Add one member by hand" item
const addOneByHand = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('button', { name: 'Add members' }))
  await user.click(await screen.findByRole('menuitem', { name: /^Add one member by hand/ }))
  await screen.findByText('New member')
}

describe('MembersTable layout', () => {
  it('names the row checkbox of a member with no name, email or number', () => {
    setDesktop(true)
    renderMembers(undefined, {}, [{ id: '3', name: '', surname: '', email: '', memberNumber: '' }])

    expect(screen.getByRole('checkbox', { name: 'Select this member' })).toBeInTheDocument()
  })

  // The global matchMedia stub matches nothing, so useBreakpointValue resolves the `base`
  // value and the list renders stacked member cards instead of the desktop table.
  it('renders stacked member cards without a table on mobile', () => {
    renderMembers()

    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    // The mobile header exposes a labelled select-all checkbox (the desktop header does not).
    expect(screen.getByText('Select all')).toBeInTheDocument()
    // Cards show the member alias (name + surname combined).
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
    expect(screen.getByText('Alan Turing')).toBeInTheDocument()
  })

  it('renders the table with column headers on desktop widths', () => {
    setDesktop(true)
    renderMembers()

    expect(screen.getByRole('table')).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'First name' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Email' })).toBeInTheDocument()
    // The labelled "Select all" checkbox is specific to the mobile header.
    expect(screen.queryByText('Select all')).not.toBeInTheDocument()
    // The checkboxes carry no visible text, so they are named by aria-label.
    expect(screen.getByRole('checkbox', { name: 'Select all' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Select Ada Lovelace' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Select Alan Turing' })).toBeInTheDocument()
  })
})

// Session replay must never record memberbase PII: rrweb skips any subtree
// carrying `ph-no-capture`, so every element rendering a member field has to sit
// inside one. See docs/analytics.md.
describe('MembersTable session replay exclusion', () => {
  it('keeps member cards out of replays on mobile', () => {
    renderMembers()

    expect(screen.getByText('Ada Lovelace').closest('.ph-no-capture')).not.toBeNull()
    expect(screen.getByText('ada@example.test', { exact: false }).closest('.ph-no-capture')).not.toBeNull()
  })

  it('keeps member table cells out of replays on desktop', () => {
    setDesktop(true)
    renderMembers()

    for (const value of ['Ada', 'Lovelace', 'ada@example.test', 'Alan', 'Turing', 'alan@example.test']) {
      expect(screen.getByRole('cell', { name: value }).closest('.ph-no-capture')).not.toBeNull()
    }
    // The row checkbox is named after the member, so its cell is excluded as well.
    expect(screen.getByRole('checkbox', { name: 'Select Ada Lovelace' }).closest('.ph-no-capture')).not.toBeNull()
    // Column headers are field names, not member data — they stay visible.
    expect(screen.getByRole('columnheader', { name: 'Email' }).closest('.ph-no-capture')).toBeNull()
  })
})

describe('MembersTable replay exclusion of echoed names', () => {
  afterEach(() => {
    outletContext.debouncedSearch = ''
  })

  it('keeps the search term in the empty state out of replays', () => {
    setDesktop(true)
    outletContext.debouncedSearch = 'Ada'
    renderMembers('/admin/memberbase/members/1', {}, [])

    expect(screen.getByText(/has “Ada” in their name/).closest('.ph-no-capture')).not.toBeNull()
  })

  it('keeps the name in the delete dialog title and list out of replays', async () => {
    setDesktop(true)
    const user = userEvent.setup()
    renderMembers()

    await user.click(screen.getByRole('checkbox', { name: 'Select Ada Lovelace' }))
    await user.click(screen.getByRole('button', { name: 'Delete' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Delete Ada Lovelace?').closest('.ph-no-capture')).not.toBeNull()
    expect(within(dialog).getByText('Ada Lovelace').closest('.ph-no-capture')).not.toBeNull()
  })
})

describe('MembersTable range summary', () => {
  const mockPagination = (page: number, totalItems: number) =>
    setReactProvidersMock({
      useRoutedPagination: () => ({ page, pagination: { lastPage: Math.ceil(totalItems / 10), totalItems } }),
    })

  afterEach(() => {
    outletContext.debouncedSearch = ''
  })

  it('shows the rows on screen out of the whole memberbase, locale formatted', () => {
    mockPagination(1, 1234)
    renderMembers('/admin/memberbase/members/1')

    expect(screen.getByText('1–2 of 1,234')).toBeInTheDocument()
  })

  it('offsets the range by the current page and rows per page', () => {
    mockPagination(3, 42)
    renderMembers('/admin/memberbase/members/3?limit=20')

    expect(screen.getByText('41–42 of 42')).toBeInTheDocument()
  })

  it('shows the range of the search results while searching', () => {
    outletContext.debouncedSearch = 'a'
    mockPagination(1, 2)
    renderMembers('/admin/memberbase/members/1')

    expect(screen.getByText('1–2 of 2')).toBeInTheDocument()
  })

  it('shows no range while the rows on screen are the previous page', () => {
    mockPagination(2, 43)
    renderMembers('/admin/memberbase/members/2', { isFetching: true, isPlaceholderData: true })

    expect(screen.queryByText(/of 43/)).not.toBeInTheDocument()
  })
})

describe('MembersTable search', () => {
  afterEach(() => {
    outletContext.debouncedSearch = ''
    navigateMock.mockClear()
    resetReactProvidersMock()
  })

  it('moves to page 1 when a search changes on a later page', () => {
    setDesktop(true)
    setReactProvidersMock({ useRoutedPagination: () => ({ page: 3, pagination: { lastPage: 5, totalItems: 42 } }) })
    const { setRows } = renderMembers('/admin/memberbase/members/3')
    expect(navigateMock).not.toHaveBeenCalled()

    outletContext.debouncedSearch = 'Ada'
    setRows([...members])

    expect(navigateMock).toHaveBeenCalledTimes(1)
    expect(navigateMock).toHaveBeenCalledWith('/admin/memberbase/members/1', { replace: true })
  })

  it('does not navigate when a search changes on page 1', () => {
    setDesktop(true)
    const { setRows } = renderMembers('/admin/memberbase/members/1')

    outletContext.debouncedSearch = 'Ada'
    setRows([...members])

    expect(navigateMock).not.toHaveBeenCalled()
  })
})

describe('MembersTable column sorting', () => {
  beforeEach(() => {
    navigateMock.mockClear()
    setDesktop(true)
  })

  const sortButton = (label: string) => screen.queryByRole('button', { name: label })

  it('makes the number, first name, last name and email columns sortable', () => {
    renderMembers()

    for (const label of ['No.', 'First name', 'Last name', 'Email']) {
      expect(sortButton(label)).toBeInTheDocument()
    }
  })

  it('shows first name ascending as the active sort when the URL has none', () => {
    renderMembers()

    expect(screen.getByRole('columnheader', { name: 'First name' })).toHaveAttribute('aria-sort', 'ascending')
    for (const label of ['Last name', 'Email', 'No.']) {
      expect(screen.getByRole('columnheader', { name: label })).not.toHaveAttribute('aria-sort')
    }
  })

  it('makes the default first name sort descending on click, then clears it', () => {
    const { unmount } = renderMembers('/admin/memberbase/members/1')

    fireEvent.click(sortButton('First name'))
    expect(navigateMock).toHaveBeenLastCalledWith('/admin/memberbase/members/1?sortBy=name&sortOrder=desc')
    unmount()

    renderMembers('/admin/memberbase/members/1?sortBy=name&sortOrder=desc')
    fireEvent.click(sortButton('First name'))
    expect(navigateMock).toHaveBeenLastCalledWith('/admin/memberbase/members/1')
  })

  it('sorts another column ascending from the default, back on page 1 and keeping other params', () => {
    renderMembers('/admin/memberbase/members/3?limit=20')

    fireEvent.click(sortButton('Last name'))

    expect(navigateMock).toHaveBeenCalledWith('/admin/memberbase/members/1?limit=20&sortBy=surname&sortOrder=asc')
  })

  it('marks the active column and cycles it asc -> desc -> unsorted', () => {
    const { unmount } = renderMembers('/admin/memberbase/members/2?sortBy=email&sortOrder=asc')

    expect(screen.getByRole('columnheader', { name: 'Email' })).toHaveAttribute('aria-sort', 'ascending')
    fireEvent.click(sortButton('Email'))
    expect(navigateMock).toHaveBeenLastCalledWith('/admin/memberbase/members/1?sortBy=email&sortOrder=desc')
    unmount()

    renderMembers('/admin/memberbase/members/2?limit=30&sortBy=email&sortOrder=desc')
    expect(screen.getByRole('columnheader', { name: 'Email' })).toHaveAttribute('aria-sort', 'descending')
    fireEvent.click(sortButton('Email'))
    expect(navigateMock).toHaveBeenLastCalledWith('/admin/memberbase/members/1?limit=30')
  })

  it('keeps the current rows in place, marked busy and locked, while a new sort loads', () => {
    renderMembers('/admin/memberbase/members/1?sortBy=name&sortOrder=asc', {
      isFetching: true,
      isPlaceholderData: true,
    })

    // The rows stay in place: no spinner row pushes the table around, only the rows are marked busy.
    expect(document.querySelector('.chakra-spinner')).toBeNull()
    const rowsBody = screen.getByRole('cell', { name: 'Ada' }).closest('tbody')
    expect(rowsBody).toHaveAttribute('aria-busy', 'true')
    expect(rowsBody).toHaveAttribute('inert')
  })

  it('switches to another column ascending (single-column sort)', () => {
    renderMembers('/admin/memberbase/members/1?sortBy=name&sortOrder=desc')

    fireEvent.click(sortButton('No.'))

    expect(navigateMock).toHaveBeenCalledWith('/admin/memberbase/members/1?sortBy=memberNumber&sortOrder=asc')
  })
})

describe('MembersTable sort line', () => {
  beforeEach(() => {
    navigateMock.mockClear()
  })

  it('names the default sort, which the URL does not carry, without a Clear sort button', () => {
    setDesktop(false)
    renderMembers('/admin/memberbase/members/1')

    expect(screen.getByText('Sorted by First name, ascending')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Clear sort' })).not.toBeInTheDocument()
  })

  it('names a descending sort', () => {
    setDesktop(false)
    renderMembers('/admin/memberbase/members/1?sortBy=email&sortOrder=desc')

    expect(screen.getByText('Sorted by Email, descending')).toBeInTheDocument()
  })

  it('offers Clear sort on mobile, where no sort headers exist, and clears it', async () => {
    setDesktop(false)
    const user = userEvent.setup()
    renderMembers('/admin/memberbase/members/2?limit=20&sortBy=name&sortOrder=asc')

    expect(screen.getByText('Sorted by First name, ascending')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear sort' }))

    expect(navigateMock).toHaveBeenCalledWith('/admin/memberbase/members/1?limit=20')
  })
})

describe('MembersTable loading', () => {
  it('shows the spinner instead of a blank table while the first rows load', () => {
    setDesktop(true)
    renderMembers('/admin/memberbase/members/1', { isFetching: true }, [])

    expect(document.querySelector('.chakra-spinner')).not.toBeNull()
    expect(screen.queryByText('No members found')).not.toBeInTheDocument()
  })

  it('shows the spinner on mobile too', () => {
    setDesktop(false)
    renderMembers('/admin/memberbase/members/1', { isFetching: true }, [])

    expect(document.querySelector('.chakra-spinner')).not.toBeNull()
  })

  it('shows the empty message once nothing is fetching', () => {
    setDesktop(true)
    renderMembers('/admin/memberbase/members/1', {}, [])

    expect(document.querySelector('.chakra-spinner')).toBeNull()
    expect(screen.getByText('No members found')).toBeInTheDocument()
  })
})

describe('MembersTable deleting', () => {
  it('goes back to page 1 keeping the page size and sort', async () => {
    setDesktop(true)
    navigateMock.mockClear()
    const user = userEvent.setup()
    renderMembers('/admin/memberbase/members/3?limit=20&sortBy=email&sortOrder=desc')

    await user.click(screen.getByRole('checkbox', { name: 'Select Ada Lovelace' }))
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete member' }))

    await waitFor(() =>
      expect(navigateMock).toHaveBeenCalledWith('/admin/memberbase/members/1?limit=20&sortBy=email&sortOrder=desc')
    )
  })
})

describe('MembersTable names without a first name', () => {
  it('shows a no first name placeholder once, and keeps the alias as the accessible name', () => {
    setDesktop(true)
    renderMembers('/admin/memberbase/members/1', {}, [
      { id: '5', name: '', surname: 'Lovelace', email: '', phone: '', memberNumber: '' },
    ])

    expect(screen.getByRole('button', { name: 'Lovelace' })).toHaveTextContent('No first name')
    expect(screen.getAllByText('Lovelace')).toHaveLength(1)
  })
})

describe('MembersTable delete list names', () => {
  it('lists a member with only an email by that email', async () => {
    setDesktop(true)
    const user = userEvent.setup()
    renderMembers('/admin/memberbase/members/1', {}, [
      { id: '4', name: '', surname: '', email: 'only@example.test', phone: '', memberNumber: '' },
    ])

    await user.click(screen.getByRole('checkbox', { name: 'Select only@example.test' }))
    await user.click(screen.getByRole('button', { name: 'Delete' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Delete only@example.test?')).toBeInTheDocument()
    expect(within(dialog).getByText('only@example.test')).toBeInTheDocument()
    expect(within(dialog).queryByText('this member')).not.toBeInTheDocument()
  })
})

describe('MembersTable toolbar and rows', () => {
  beforeEach(() => {
    membersCount.total = 0
    setSearchMock.mockClear()
    setDesktop(true)
  })

  afterEach(() => {
    outletContext.debouncedSearch = ''
    membersCount.total = 0
    resetReactProvidersMock()
  })

  it('shows no count until the list has loaded', () => {
    // The page's fallback pagination while the first page loads
    setReactProvidersMock({
      useRoutedPagination: () => ({
        page: 1,
        pagination: { totalItems: 0, currentPage: 0, lastPage: 0, previousPage: null, nextPage: null },
      }),
    })
    renderMembers('/admin/memberbase/members/1', { loading: true, isFetching: true }, [])

    expect(screen.queryByText(/^\d[\d,]* members?$/)).not.toBeInTheDocument()
    expect(screen.getByText('Sorted by First name, ascending')).toBeInTheDocument()

    setReactProvidersMock({ useRoutedPagination: () => ({ page: 1, pagination: { totalItems: 2 } }) })
    outletContext.debouncedSearch = 'a'
    membersCount.total = undefined as unknown as number
    cleanup()
    renderMembers()

    expect(screen.queryByText(/^\d[\d,]* members? of /)).not.toBeInTheDocument()
  })

  it('shows a clear search empty state and clears the search from it', async () => {
    outletContext.debouncedSearch = 'zzz'
    const user = userEvent.setup()
    renderMembers('/admin/memberbase/members/1', {}, [])

    expect(screen.getByText('No members match')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear the search' }))

    expect(setSearchMock).toHaveBeenCalledWith('')
  })

  it('swaps the search for the selection bar while rows are ticked, and clears the selection', async () => {
    const user = userEvent.setup()
    renderMembers()

    expect(screen.getByRole('textbox', { name: 'Search members' })).toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: 'Select Ada Lovelace' }))

    expect(screen.getByText('1 selected')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Search members' })).not.toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'Ada' }).closest('tr')).toHaveAttribute('aria-selected', 'true')

    await user.click(screen.getByRole('button', { name: 'Clear selection' }))

    expect(screen.queryByText('1 selected')).not.toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Search members' })).toBeInTheDocument()
  })

  it('lists a census with its search and sort, and no delete all', () => {
    membersCount.total = 2
    setReactProvidersMock({ useRoutedPagination: () => ({ page: 1, pagination: { totalItems: 2 } }) })
    renderMembers('/admin/memberbase/members/1?census=c1')

    expect(screen.getByRole('textbox', { name: 'Search members' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'First name' })).toBeInTheDocument()
    expect(screen.getByText('Sorted by First name, ascending')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add members' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'More actions' })).not.toBeInTheDocument()
  })

  it('removes the selected members from the census it shows, without a delete', async () => {
    const user = userEvent.setup()
    setReactProvidersMock({ useRoutedPagination: () => ({ page: 1, pagination: { totalItems: 2 } }) })
    groupsState.censuses = [census('c1', 'Board', 2)]
    renderMembers('/admin/memberbase/members/1?census=c1')

    await user.click(screen.getByRole('checkbox', { name: 'Select Ada Lovelace' }))
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Remove from census' }))
    await user.click(screen.getByRole('button', { name: 'Remove members' }))

    expect(groupUpdate.mutate).toHaveBeenCalledTimes(1)
    expect(groupUpdate.mutate).toHaveBeenCalledWith(
      { groupId: 'c1', body: { removeMembers: ['1'] } },
      expect.any(Object)
    )
  })

  it('refetches the members once the census removal lands', async () => {
    const user = userEvent.setup()
    setReactProvidersMock({ useRoutedPagination: () => ({ page: 1, pagination: { totalItems: 2 } }) })
    groupsState.censuses = [census('c1', 'Board', 2)]
    groupUpdate.mutate.mockImplementation((_variables, options: { onSuccess: () => void }) => options.onSuccess())
    invalidateMembers.mockClear()
    renderMembers('/admin/memberbase/members/1?census=c1')

    await user.click(screen.getByRole('checkbox', { name: 'Select Ada Lovelace' }))
    await user.click(screen.getByRole('button', { name: 'Remove from census' }))
    await user.click(screen.getByRole('button', { name: 'Remove members' }))

    expect(invalidateMembers).toHaveBeenCalledTimes(1)
  })

  describe('census header', () => {
    beforeEach(() => {
      groupsState.censuses = []
      groupsState.autoGroup = undefined
      groupsState.detail = undefined
      navigateMock.mockReset()
    })

    it('titles all members and votes with the auto group', async () => {
      const user = userEvent.setup()
      groupsState.autoGroup = census('auto', 'All Members', 2, true)
      renderMembers()

      expect(screen.getByRole('heading', { level: 2, name: 'All members' })).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Create a vote with all members' }))

      expect(navigateMock).toHaveBeenCalledWith(generatePath(Routes.processes.create, { groupId: 'auto' }))
    })

    it('titles a census with its count and votes with it', async () => {
      const user = userEvent.setup()
      setReactProvidersMock({ useRoutedPagination: () => ({ page: 1, pagination: { totalItems: 2 } }) })
      groupsState.censuses = [census('c1', 'Board', 2)]
      renderMembers('/admin/memberbase/members/1?census=c1')

      expect(screen.getByRole('heading', { level: 2, name: 'Board' })).toBeInTheDocument()
      expect(screen.getByText('2 members')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Create a vote with this census' }))

      expect(navigateMock).toHaveBeenCalledWith(generatePath(Routes.processes.create, { groupId: 'c1' }))
    })

    it('disables the vote of an empty census and says how to enable it', async () => {
      const user = userEvent.setup()
      setReactProvidersMock({ useRoutedPagination: () => ({ page: 1, pagination: { totalItems: 0 } }) })
      groupsState.censuses = [census('c1', 'Board', 0)]
      renderMembers('/admin/memberbase/members/1?census=c1', {}, [])

      const vote = screen.getByRole('button', { name: 'Create a vote with this census' })
      expect(vote).toHaveAttribute('aria-disabled', 'true')
      expect(vote).toHaveAccessibleDescription('Add members to the census to create a vote.')
      await user.click(vote)

      expect(navigateMock).not.toHaveBeenCalled()
    })

    it('shows the empty census with an add menu that opens the add dialog', async () => {
      const user = userEvent.setup()
      setReactProvidersMock({ useRoutedPagination: () => ({ page: 1, pagination: { totalItems: 0 } }) })
      groupsState.censuses = [census('c1', 'Board', 0)]
      groupsState.detail = { ...census('c1', 'Board', 0), memberIds: [] }
      renderMembers('/admin/memberbase/members/1?census=c1', {}, [])

      const emptyState = screen.getByText('This census has no members yet.').parentElement as HTMLElement
      await user.click(within(emptyState).getByRole('button', { name: 'Add members' }))
      await user.click(await screen.findByRole('menuitem', { name: /^Pick from all members/ }))

      const dialog = await screen.findByRole('dialog')
      expect(within(dialog).getByText('Add members to "Board"')).toBeInTheDocument()
    })

    it('opens the new member row from the census menu, to join the census', async () => {
      const user = userEvent.setup()
      groupsState.censuses = [census('c1', 'Board', 2)]
      membersCount.total = 2
      setReactProvidersMock({ useRoutedPagination: () => ({ page: 1, pagination: { totalItems: 2 } }) })
      renderMembers('/admin/memberbase/members/1?census=c1')

      await user.click(screen.getByRole('button', { name: 'Add members' }))
      await user.click(await screen.findByRole('menuitem', { name: /^Add a new member/ }))
      expect(await screen.findByText('New member')).toBeInTheDocument()
    })

    it('shows an empty census with no toolbar, only its one add button', () => {
      setReactProvidersMock({ useRoutedPagination: () => ({ page: 1, pagination: { totalItems: 0 } }) })
      groupsState.censuses = [census('c1', 'Board', 0)]
      groupsState.detail = { ...census('c1', 'Board', 0), memberIds: [] }
      renderMembers('/admin/memberbase/members/1?census=c1', {}, [])

      expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
      expect(screen.getAllByRole('button', { name: 'Add members' })).toHaveLength(1)
      expect(screen.queryByTestId('members-import-open')).not.toBeInTheDocument()
    })

    it('hides the vote when there is no auto group to vote with', () => {
      renderMembers()

      expect(screen.queryByRole('button', { name: 'Create a vote with this census' })).not.toBeInTheDocument()
    })
  })

  it('clears the selection when another census is opened', async () => {
    const user = userEvent.setup()
    const { router } = renderMembers()

    await user.click(screen.getByRole('checkbox', { name: 'Select Ada Lovelace' }))
    expect(screen.getByText('1 selected')).toBeInTheDocument()
    act(() => {
      void router.navigate('/admin/memberbase/members/1?census=c1')
    })

    await waitFor(() => expect(screen.queryByText('1 selected')).not.toBeInTheDocument())
  })

  it('says why a member has no email, without printing a phone number', () => {
    renderMembers('/admin/memberbase/members/1', {}, [
      { id: '3', name: 'Grace', surname: 'Hopper', email: '', phone: '600000002', memberNumber: '3' },
      { id: '4', name: 'Edsger', surname: 'Dijkstra', email: '', phone: '', memberNumber: '4' },
    ])

    expect(screen.getByText('No email')).toBeInTheDocument()
    expect(screen.getByText('No email or mobile')).toBeInTheDocument()
    expect(screen.queryByText('600000002')).not.toBeInTheDocument()
  })

  it('offers delete all from the toolbar menu once there are members', async () => {
    membersCount.total = 2
    const user = userEvent.setup()
    renderMembers()

    await user.click(screen.getByRole('button', { name: 'More actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete all members' }))

    expect(within(await screen.findByRole('dialog')).getByText('Delete 2 members?')).toBeInTheDocument()
  })

  it('hides delete all while the list is searched', () => {
    membersCount.total = 2
    outletContext.debouncedSearch = 'Ada'
    renderMembers()

    expect(screen.queryByRole('button', { name: 'More actions' })).not.toBeInTheDocument()
  })

  it('offers no add menu on an import, which lists only the members it added', () => {
    renderMembers('/admin/memberbase/members/1?import=i1')

    expect(screen.queryByRole('button', { name: 'Add members' })).not.toBeInTheDocument()
  })

  it('deletes a tracked import by the ids of every page it selects, never the whole organization', async () => {
    matchState.matching = 30
    matchState.ids = Array.from({ length: 30 }, (_, index) => `m${index}`)
    deleteMutateAsync.mockReset().mockResolvedValue(undefined)
    const user = userEvent.setup()
    renderMembers('/admin/memberbase/members/1?import=i1')

    await user.click(screen.getByRole('checkbox', { name: 'Select all' }))
    await user.click(screen.getByRole('button', { name: 'Select all 30 that match' }))
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete 30 members' }))

    await waitFor(() => expect(deleteMutateAsync).toHaveBeenCalledTimes(1))
    expect(deleteMutateAsync).toHaveBeenCalledWith({ ids: matchState.ids })
    expect(resolveIds).toHaveBeenCalledWith(expect.objectContaining({ importId: 'i1' }), true)
    matchState.matching = undefined
  })

  it('starts a census from the members of a tracked import, by its filter', async () => {
    matchState.matching = 30
    matchState.ids = Array.from({ length: 30 }, (_, index) => `m${index}`)
    createGroupMutateAsync.mockClear()
    const user = userEvent.setup()
    renderMembers('/admin/memberbase/members/1?import=i1')

    await user.click(screen.getByRole('checkbox', { name: 'Select all' }))
    await user.click(screen.getByRole('button', { name: 'Select all 30 that match' }))
    await user.click(screen.getByRole('button', { name: 'Add to a census' }))
    await user.click(await screen.findByRole('menuitem', { name: 'New census…' }))
    await user.type(await screen.findByRole('textbox', { name: 'Census name' }), 'Autumn')
    await user.click(screen.getByRole('button', { name: 'Create census' }))

    await waitFor(() => expect(createGroupMutateAsync).toHaveBeenCalledTimes(1))
    expect(createGroupMutateAsync).toHaveBeenCalledWith({
      title: 'Autumn',
      filter: expect.objectContaining({ importId: 'i1' }),
    })
    matchState.matching = undefined
  })

  describe('the undo of a tracked import', () => {
    const importRecord = (revertibleUntil: string): ImportRecord => ({
      id: 'i1',
      jobId: 'job1',
      status: 'completed',
      labels: [],
      total: 2,
      added: 2,
      updated: 0,
      unchanged: 0,
      review: 0,
      createdAt: '2026-12-18T10:32:00.000Z',
      revertibleUntil,
      revertedAt: null,
      revertJobId: null,
    })
    const DAY_MS = 24 * 60 * 60 * 1000

    beforeEach(() => {
      importUndo.record = undefined
      importUndo.state = { status: 'idle' }
    })

    it('offers the undo while the import window is open', async () => {
      importUndo.record = importRecord(new Date(Date.now() + DAY_MS).toISOString())
      renderMembers('/admin/memberbase/members/1?import=i1')

      expect(await screen.findByRole('button', { name: 'Undo this import' })).toBeInTheDocument()
    })

    it('offers no undo once the import window has passed', () => {
      importUndo.record = importRecord(new Date(Date.now() - DAY_MS).toISOString())
      renderMembers('/admin/memberbase/members/1?import=i1')

      expect(screen.queryByRole('button', { name: 'Undo this import' })).not.toBeInTheDocument()
    })

    it('leaves the import view once its undo is done', () => {
      importUndo.record = importRecord(new Date(Date.now() + DAY_MS).toISOString())
      importUndo.state = { status: 'done' }
      renderMembers('/admin/memberbase/members/1?import=i1')

      expect(navigateMock).toHaveBeenCalledTimes(1)
      expect(navigateMock.mock.calls[0][0]).not.toContain('import=')
    })
  })

  it('lists up to six names in the delete dialog and counts the rest', async () => {
    const many = Array.from({ length: 7 }, (_, index) => ({
      id: `${index + 10}`,
      name: `Name${index}`,
      surname: 'Member',
      email: `member${index}@example.test`,
      phone: '',
      memberNumber: `${index}`,
    }))
    const user = userEvent.setup()
    renderMembers('/admin/memberbase/members/1', {}, many)

    await user.click(screen.getByRole('checkbox', { name: 'Select all' }))
    await user.click(screen.getByRole('button', { name: 'Delete' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Delete 7 members?')).toBeInTheDocument()
    expect(within(dialog).getByText('Name0 Member')).toBeInTheDocument()
    expect(within(dialog).getByText('Name5 Member')).toBeInTheDocument()
    expect(within(dialog).queryByText('Name6 Member')).not.toBeInTheDocument()
    expect(within(dialog).getByText('and 1 more')).toBeInTheDocument()
  })
})

const label = (id: string, name: string, count: number): MemberLabel => ({
  id,
  name,
  membersCount: count,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
})

describe('MembersTable labels, filters and census', () => {
  beforeEach(() => {
    setDesktop(true)
    membersCount.total = 2
    groupsState.autoGroup = census('auto', 'All members', 2, true)
    labelsState.labels = [label('l1', 'Board', 1), label('l2', 'Volunteers', 5), label('l3', 'Treasury', 3)]
  })

  afterEach(() => {
    outletContext.debouncedSearch = ''
    membersCount.total = 0
    setSearchMock.mockClear()
    navigateMock.mockClear()
    resetReactProvidersMock()
  })

  it('adds a labels column before the expand button', () => {
    renderMembers()

    expect(screen.getByRole('columnheader', { name: 'Labels' })).toBeInTheDocument()
  })

  it('shows the rarest label of a member, and "and N more" naming the rest on hover', async () => {
    const user = userEvent.setup()
    renderMembers('/admin/memberbase/members/1', {}, [{ ...members[0], labels: ['l2', 'l3', 'l1'] }])

    expect(screen.getByText('Board')).toBeInTheDocument()
    expect(screen.queryByText('Treasury')).not.toBeInTheDocument()
    expect(screen.queryByText('Volunteers')).not.toBeInTheDocument()
    await user.hover(screen.getByText('and 2 more'))

    expect(await screen.findByRole('tooltip')).toHaveTextContent('Treasury, Volunteers')
  })

  it('names the labels in the title, and hides the vote button, while the list is filtered', () => {
    const { unmount } = renderMembers()

    expect(screen.getByRole('heading', { name: 'All members' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create a vote with all members' })).toBeInTheDocument()
    unmount()

    renderMembers('/admin/memberbase/members/1?labels=l2,l3')

    expect(screen.getByRole('heading', { name: 'Volunteers and Treasury' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Create a vote with all members' })).not.toBeInTheDocument()
  })

  it('names the quick lists in the title after the labels', () => {
    renderMembers('/admin/memberbase/members/1?labels=l2&conditions=noEmail,under30')

    expect(screen.getByRole('heading', { name: 'Volunteers, No email, and Under 30' })).toBeInTheDocument()
  })

  it('counts the census rows out of the census size while a filter is on', () => {
    groupsState.censuses = [census('c1', 'Board', 2)]
    setReactProvidersMock({ useRoutedPagination: () => ({ page: 1, pagination: { totalItems: 1 } }) })
    renderMembers('/admin/memberbase/members/1?census=c1&labels=l2', {}, [members[0]])

    expect(screen.getByText('1 member of 2')).toBeInTheDocument()
  })

  it('sorts a census by the columns the table offers', async () => {
    groupsState.censuses = [census('c1', 'Board', 2)]
    setReactProvidersMock({ useRoutedPagination: () => ({ page: 1, pagination: { totalItems: 2 } }) })
    const user = userEvent.setup()
    renderMembers('/admin/memberbase/members/1?census=c1')

    await user.click(screen.getByRole('button', { name: 'Last name' }))

    expect(navigateMock).toHaveBeenCalledWith(expect.stringContaining('census=c1&sortBy=surname&sortOrder=asc'))
  })

  it('shows a filtered empty state that clears the filters, not the empty census message', async () => {
    groupsState.censuses = [census('c1', 'Board', 0)]
    const user = userEvent.setup()
    setReactProvidersMock({ useRoutedPagination: () => ({ page: 1, pagination: { totalItems: 0 } }) })
    renderMembers('/admin/memberbase/members/1?census=c1&labels=l2', {}, [])

    expect(screen.getByText('No members match')).toBeInTheDocument()
    expect(screen.queryByText('This census has no members yet.')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Remove filters and search' }))

    expect(navigateMock).toHaveBeenCalledWith(expect.not.stringContaining('labels'))
    expect(setSearchMock).toHaveBeenCalledWith('')
  })
})

describe('MembersTable unsaved member edits', () => {
  beforeEach(() => {
    setDesktop(true)
    navigateMock.mockClear()
  })

  afterEach(() => {
    navigateMock.mockReset()
    editMutate.mockReset()
    editState.isPending = false
    resetReactProvidersMock()
  })

  // The sort headers and the delete flow navigate through the router, so a blocked move reaches the dialog.
  const useRouterForNavigation = (router: ReturnType<typeof renderMembers>['router']) =>
    navigateMock.mockImplementation((to: string) => router.navigate(to))

  it('moves to page 1 after deleting the open member from its row, without asking', async () => {
    const user = userEvent.setup()
    const { router } = renderMembers('/admin/memberbase/members/2')
    useRouterForNavigation(router)

    await user.click(screen.getByRole('button', { name: "Open Ada Lovelace's card" }))
    await user.type(screen.getByLabelText(/^First name/), 'X')
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete member' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/memberbase/members/1'))
    expect(screen.queryByText('Discard your changes?')).not.toBeInTheDocument()
  })

  it('disables the search while the open row has edits, and enables it once they are discarded', async () => {
    const user = userEvent.setup()
    renderMembers()

    await user.click(screen.getByRole('button', { name: "Open Ada Lovelace's card" }))
    await user.type(screen.getByLabelText(/^First name/), 'X')

    expect(screen.getByRole('textbox', { name: 'Search members' })).toBeDisabled()
    expect(screen.getByText('Save or discard your changes to search')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Discard changes' }))

    expect(screen.getByRole('textbox', { name: 'Search members' })).toBeEnabled()
    expect(screen.queryByText('Save or discard your changes to search')).not.toBeInTheDocument()
  })

  it('disables Discard in the dialog while a save is in flight, and moves on when the save lands', async () => {
    const user = userEvent.setup()
    const { router, setRows } = renderMembers()
    useRouterForNavigation(router)
    editMutate.mockImplementation(() => {
      editState.isPending = true
    })

    await user.click(screen.getByRole('button', { name: "Open Ada Lovelace's card" }))
    await user.type(screen.getByLabelText(/^First name/), 'X')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(editMutate).toHaveBeenCalledTimes(1))
    setRows([...members])

    await user.click(screen.getByRole('button', { name: 'Last name' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('button', { name: 'Discard changes' })).toBeDisabled()
    expect(router.state.location.search).toBe('')

    const [, options] = editMutate.mock.calls[0]
    editState.isPending = false
    await act(async () => {
      options.onSuccess()
    })

    expect(await screen.findByText('Member updated successfully!')).toBeInTheDocument()
    await waitFor(() => expect(router.state.location.search).toBe('?sortBy=surname&sortOrder=asc'))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('moves on without asking when the open row has no edits', async () => {
    const user = userEvent.setup()
    const { router } = renderMembers()
    useRouterForNavigation(router)

    await user.click(screen.getByRole('button', { name: "Open Ada Lovelace's card" }))
    await user.click(screen.getByRole('button', { name: 'Last name' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(router.state.location.search).toBe('?sortBy=surname&sortOrder=asc')
  })

  it('asks before a page change drops the edits, and cancel keeps them', async () => {
    const user = userEvent.setup()
    const { router } = renderMembers()
    useRouterForNavigation(router)

    await user.click(screen.getByRole('button', { name: "Open Ada Lovelace's card" }))
    await user.type(screen.getByLabelText(/^First name/), 'X')
    // The blocked navigation lands after the act scope; findByRole waits for it
    act(() => {
      void router.navigate('/admin/memberbase/members/2')
    })

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Discard your changes?')).toBeInTheDocument()
    expect(within(dialog).getByText("The changes to this member haven't been saved.")).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(router.state.location.pathname).toBe('/admin/memberbase/members/1')
    expect(screen.getByLabelText(/^First name/)).toHaveValue('AdaX')
  })

  it('asks before a census change drops the edits, and cancel keeps them', async () => {
    const user = userEvent.setup()
    const { router } = renderMembers()

    await user.click(screen.getByRole('button', { name: "Open Ada Lovelace's card" }))
    await user.type(screen.getByLabelText(/^First name/), 'X')
    act(() => {
      void router.navigate('/admin/memberbase/members/1?census=c1')
    })

    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(router.state.location.search).toBe('')
    expect(screen.getByLabelText(/^First name/)).toHaveValue('AdaX')
  })

  it('asks before a sort change, and confirm drops the edits and moves on', async () => {
    const user = userEvent.setup()
    const { router } = renderMembers()
    useRouterForNavigation(router)

    await user.click(screen.getByRole('button', { name: "Open Ada Lovelace's card" }))
    await user.type(screen.getByLabelText(/^First name/), 'X')
    await user.click(screen.getByRole('button', { name: 'Last name' }))

    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Discard changes' }))

    await waitFor(() => expect(router.state.location.search).toBe('?sortBy=surname&sortOrder=asc'))
    expect(screen.queryByLabelText(/^First name/)).not.toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })
})

describe('MembersTable add menu', () => {
  beforeEach(() => {
    setDesktop(true)
    navigateMock.mockReset()
    clearMemberDraft()
  })

  afterEach(() => {
    clearMemberDraft()
    resetReactProvidersMock()
  })

  it('opens a menu with the import and the one-member item', async () => {
    const user = userEvent.setup()
    renderMembers()

    await user.click(screen.getByRole('button', { name: 'Add members' }))

    expect(await screen.findByTestId('members-import-open')).toHaveTextContent('Import a file')
    expect(screen.getByRole('menuitem', { name: /^Add one member by hand/ })).toBeInTheDocument()
  })

  it('goes to the import page from the menu', async () => {
    const user = userEvent.setup()
    renderMembers()

    await user.click(screen.getByRole('button', { name: 'Add members' }))
    await user.click(await screen.findByTestId('members-import-open'))

    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith(Routes.dashboard.memberbase.import))
  })

  it('opens the new row from the menu, which closes', async () => {
    const user = userEvent.setup()
    renderMembers()

    await addOneByHand(user)

    expect(screen.queryByRole('menuitem', { name: /^Add one member by hand/ })).not.toBeInTheDocument()
    expect(screen.getByLabelText(/^First name/)).toHaveFocus()
  })

  it('opens the new row from the import page hand-off once, and clears the hand-off from the router', async () => {
    const router = createTestMemoryRouter(
      [{ path: '*', element: <MembersRoute state={{}} tableColumns={columns} /> }],
      { initialEntries: [{ pathname: '/admin/memberbase/members/1', state: { addMember: true } }] }
    )
    // The real router takes the replace, so the state it leaves is what a reload or back would read
    navigateMock.mockImplementation((to: string, options: object) => router.navigate(to, options))
    const view = render(<TestRouterProvider router={router} />)

    expect(await screen.findByText('New member')).toBeInTheDocument()
    expect(router.state.location.state).toBeNull()

    await userEvent.setup().keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByText('New member')).not.toBeInTheDocument())
    view.rerender(<TestRouterProvider router={router} />)

    expect(screen.queryByText('New member')).not.toBeInTheDocument()
  })

  it('keeps the toolbar while the list loads, so a populated list does not jump', () => {
    setReactProvidersMock({ useRoutedPagination: () => ({ page: 1, pagination: { totalItems: 0 } }) })
    renderMembers(undefined, { loading: true }, [])

    expect(screen.getByRole('textbox', { name: 'Search members' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add members' })).toBeInTheDocument()
    expect(screen.queryByText('You have no members yet')).not.toBeInTheDocument()
  })

  it('leaves the focus on the member that took the new row slot', async () => {
    const user = userEvent.setup()
    renderMembers()

    await addOneByHand(user)
    await user.click(screen.getByRole('button', { name: "Open Ada Lovelace's card" }))

    expect(screen.getByLabelText(/^First name/)).toHaveValue('Ada')
    expect(screen.getByRole('button', { name: 'Add members' })).not.toHaveFocus()
  })

  it('lists the phone sheet item in the new row, focusing its first field', async () => {
    const user = userEvent.setup()
    setDesktop(false)
    renderMembers()

    await user.click(screen.getByRole('button', { name: 'Add members' }))
    await user.click(await screen.findByRole('button', { name: /^Add one member by hand/ }))

    await screen.findByText('New member')
    await waitFor(() => expect(screen.getByLabelText(/^First name/)).toHaveFocus())
  })

  describe('first-run empty state', () => {
    beforeEach(() => {
      setReactProvidersMock({ useRoutedPagination: () => ({ page: 1, pagination: { totalItems: 0 } }) })
    })

    const saveFirstMember = async (user: ReturnType<typeof userEvent.setup>) => {
      addMutate.mockImplementation((_payload, options) => options.onSuccess({ count: 1 }))
      renderMembers(undefined, {}, [])
      await addOneByHand(user)
      await user.type(screen.getByLabelText(/^First name/), 'Grace')
      await user.click(screen.getByRole('button', { name: 'Save member' }))
    }

    afterEach(() => {
      refetchList.mockReset()
      refetchList.mockImplementation(() => Promise.resolve([]))
      invalidateMembers.mockReset()
      invalidateMembers.mockImplementation(() => Promise.resolve([]))
    })

    it('keeps the new row until the list refetch settles, with no empty state between', async () => {
      const user = userEvent.setup()
      let listed!: () => void
      refetchList.mockImplementationOnce(() => new Promise((resolve) => (listed = () => resolve([]))))
      await saveFirstMember(user)

      await waitFor(() => expect(refetchList).toHaveBeenCalled())
      expect(screen.getByText('New member')).toBeInTheDocument()
      expect(screen.queryByText('You have no members yet')).not.toBeInTheDocument()

      listed()
      await waitFor(() => expect(screen.queryByText('New member')).not.toBeInTheDocument())
    })

    it('closes the row without waiting on the side queries, whose refetch never settles', async () => {
      const user = userEvent.setup()
      invalidateMembers.mockImplementation(() => new Promise(() => {}))
      await saveFirstMember(user)

      await waitFor(() => expect(screen.queryByText('New member')).not.toBeInTheDocument())
    })

    it('closes the row when the list refetch fails, the add having gone through', async () => {
      const user = userEvent.setup()
      refetchList.mockImplementation(() => Promise.reject(new Error('down')))
      await saveFirstMember(user)

      await waitFor(() => expect(screen.queryByText('New member')).not.toBeInTheDocument())
    })

    it('hands focus back to its add menu once the new row closes', async () => {
      const user = userEvent.setup()
      renderMembers(undefined, {}, [])

      await addOneByHand(user)
      await user.keyboard('{Escape}')

      expect(await screen.findByRole('button', { name: 'Add members' })).toHaveFocus()
    })

    it('hands focus back to its add menu after saving the first member', async () => {
      const user = userEvent.setup()
      addMutate.mockImplementation((_payload, options) => options.onSuccess({ count: 1 }))
      setReactProvidersMock({
        useRoutedPagination: () => ({ page: 1, pagination: { totalItems: 0 } }),
        useOrganization: () => ({ organization: { address: '0x00000000000000000000000000000000000000AA' } }),
      })
      renderMembers(undefined, {}, [])

      await addOneByHand(user)
      await user.type(screen.getByLabelText(/^First name/), 'Grace')
      await user.click(screen.getByRole('button', { name: 'Save member' }))

      expect(await screen.findByRole('button', { name: 'Add members' })).toHaveFocus()
    })

    it('offers the add menu in place of the table, with no search', () => {
      renderMembers(undefined, {}, [])

      expect(screen.getByText('You have no members yet')).toBeInTheDocument()
      expect(screen.getByText('Import your list or add them one by one.')).toBeInTheDocument()
      expect(screen.queryByRole('textbox', { name: 'Search members' })).not.toBeInTheDocument()
    })

    it('says the members will show once an import still running ends', () => {
      importJob.pending = true
      renderMembers(undefined, {}, [])

      expect(screen.getByText('You have no members yet')).toBeInTheDocument()
      expect(screen.getByText('Your members will show here once the import ends.')).toBeInTheDocument()
      expect(screen.queryByText('Import your list or add them one by one.')).not.toBeInTheDocument()
    })

    it('goes to the import page from its menu', async () => {
      const user = userEvent.setup()
      renderMembers(undefined, {}, [])

      await user.click(screen.getByRole('button', { name: 'Add members' }))
      await user.click(await screen.findByTestId('members-import-open'))

      await waitFor(() => expect(navigateMock).toHaveBeenCalledWith(Routes.dashboard.memberbase.import))
    })

    it('opens the new row from its menu', async () => {
      const user = userEvent.setup()
      renderMembers(undefined, {}, [])

      await addOneByHand(user)

      expect(screen.queryByText('You have no members yet')).not.toBeInTheDocument()
    })
  })
})

describe('MembersTable new member row', () => {
  const ORG = '0x00000000000000000000000000000000000000AA'
  const processId = '6650f0c0c0c0c0c0c0c0c0c0'

  beforeEach(() => {
    setDesktop(true)
    clearMemberDraft()
    addMutate.mockReset()
    buy.leave = undefined
    groupsState.censuses = [census('c1', 'Board', 2)]
    setReactProvidersMock({ useOrganization: () => ({ organization: { address: ORG } }) })
  })

  afterEach(() => {
    clearMemberDraft()
    resetReactProvidersMock()
  })

  it('closes the row on Save member, and hands focus back to the Add members button', async () => {
    const user = userEvent.setup()
    addMutate.mockImplementation((_payload, options) => options.onSuccess({ count: 1 }))
    renderMembers()

    await addOneByHand(user)
    await user.type(screen.getByLabelText(/^First name/), 'Grace')
    await user.click(screen.getByRole('button', { name: 'Save member' }))

    await waitFor(() => expect(screen.queryByText('New member')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Add members' })).toHaveFocus()
  })

  it('reopens a refused member in the new row, filled in', async () => {
    saveMemberDraft({ organization: ORG, processId, values: { name: 'Grace', surname: 'Hopper' }, passwordHash: 'h' })
    renderMembers()

    expect(await screen.findByText('New member')).toBeInTheDocument()
    expect(screen.getByLabelText(/^First name/)).toHaveValue('Grace')
  })

  it('keeps a draft out of an import view and the review view, and opens it once the list is back', async () => {
    saveMemberDraft({ organization: ORG, processId, censusId: undefined, values: { name: 'Grace' }, passwordHash: 'h' })
    const view = renderMembers('/admin/memberbase/members/1?import=imp1')
    expect(screen.queryByText('New member')).not.toBeInTheDocument()

    await act(async () => {
      await view.router.navigate('/admin/memberbase/members/1?view=review')
    })
    expect(screen.queryByText('New member')).not.toBeInTheDocument()

    await act(async () => {
      await view.router.navigate('/admin/memberbase/members/1')
    })
    expect(await screen.findByText('New member')).toBeInTheDocument()
    expect(screen.getByLabelText(/^First name/)).toHaveValue('Grace')
  })

  it('reopens a census draft only in that census view', async () => {
    saveMemberDraft({ organization: ORG, processId, censusId: 'c1', values: { name: 'Grace' }, passwordHash: 'h' })
    const view = renderMembers()

    expect(screen.queryByText('New member')).not.toBeInTheDocument()
    await act(async () => {
      await view.router.navigate('/admin/memberbase/members/1?census=c1')
    })

    expect(await screen.findByText('New member')).toBeInTheDocument()
    expect(screen.getByLabelText(/^First name/)).toHaveValue('Grace')
  })

  it('adds a bought census draft to its census once it is sent again', async () => {
    addMutate.mockImplementation((_payload, options) => options.onSuccess({ count: 1, memberIds: ['m-new'] }))
    groupUpdate.mutateAsync.mockResolvedValue(undefined)
    saveMemberDraft({ organization: ORG, processId, censusId: 'c1', values: { name: 'Grace' }, passwordHash: 'h' })
    markMemberDraftBought(processId)
    renderMembers('/admin/memberbase/members/1?census=c1')

    await waitFor(() =>
      expect(groupUpdate.mutateAsync).toHaveBeenCalledWith({ groupId: 'c1', body: { addMembers: ['m-new'] } })
    )
  })

  it('keeps a new row open when the view changes to a census, so it joins the census', async () => {
    const user = userEvent.setup()
    const view = renderMembers()

    await addOneByHand(user)
    expect(screen.getByText('New member')).toBeInTheDocument()
    await act(async () => {
      await view.router.navigate('/admin/memberbase/members/1?census=c1')
    })

    expect(screen.getByText('New member')).toBeInTheDocument()
  })

  it('gives way to the empty list while the row is open, and takes it back once the row closes', async () => {
    const user = userEvent.setup()
    setReactProvidersMock({ useRoutedPagination: () => ({ page: 1, pagination: { totalItems: 0 } }) })
    renderMembers(undefined, {}, [])
    expect(screen.getByText('You have no members yet')).toBeInTheDocument()

    await addOneByHand(user)
    expect(screen.getByText('New member')).toBeInTheDocument()
    expect(screen.queryByText('No members found')).not.toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(screen.getByText('You have no members yet')).toBeInTheDocument()
  })

  it('lets the buy action of a refused add leave with the typed member, without the discard dialog', async () => {
    const user = userEvent.setup()
    addMutate.mockImplementation((_payload, options) => options.onError(new Error('payment required')))
    const view = renderMembers()
    const checkoutPath = `/admin/process/${processId}/census/checkout`
    buy.leave = () => {
      void view.router.navigate(checkoutPath)
    }

    await addOneByHand(user)
    await user.type(screen.getByLabelText(/^First name/), 'Grace')
    await user.click(screen.getByRole('button', { name: 'Save member' }))
    await user.click(await screen.findByRole('button', { name: 'Add voter places' }))

    await waitFor(() => expect(view.router.state.location.pathname).toBe(checkoutPath))
    expect(screen.queryByText('Discard your changes?')).not.toBeInTheDocument()
  })

  it('asks before the buy action of a discarded refused add drops the edits of another row', async () => {
    const user = userEvent.setup()
    addMutate.mockImplementation((_payload, options) => options.onError(new Error('payment required')))
    const view = renderMembers()
    buy.leave = () => {
      void view.router.navigate(`/admin/process/${processId}/census/checkout`)
    }

    await addOneByHand(user)
    await user.type(screen.getByLabelText(/^First name/), 'Grace')
    await user.click(screen.getByRole('button', { name: 'Save member' }))
    await user.click(await screen.findByRole('button', { name: 'Discard changes' }))
    await waitFor(() => expect(screen.queryByText('New member')).not.toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: "Open Ada Lovelace's card" }))
    await user.type(screen.getByLabelText(/^First name/), 'X')
    await user.click(await screen.findByRole('button', { name: 'Add voter places' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Discard your changes?')).toBeInTheDocument()
    expect(view.router.state.location.pathname).toBe('/admin/memberbase/members/1')
    expect(screen.getByLabelText(/^First name/)).toHaveValue('AdaX')
  })
})

describe('MembersTable member rows opened in place', () => {
  beforeEach(() => {
    setDesktop(true)
  })

  afterEach(() => {
    resetReactProvidersMock()
    breakpoint.cards = null
  })

  it('opens the edit form under the member row, and opening another row closes the first', async () => {
    const user = userEvent.setup()
    renderMembers()

    await user.click(screen.getByRole('button', { name: "Open Ada Lovelace's card" }))
    expect(screen.getByLabelText(/^First name/)).toHaveValue('Ada')

    await user.click(screen.getByRole('button', { name: "Open Alan Turing's card" }))
    expect(screen.getAllByLabelText(/^First name/)).toHaveLength(1)
    expect(screen.getByLabelText(/^First name/)).toHaveValue('Alan')
  })

  it('keeps a row closed when its member comes back after leaving the list, without moving focus', async () => {
    const user = userEvent.setup()
    const view = renderMembers()

    await user.click(screen.getByRole('button', { name: "Open Ada Lovelace's card" }))
    view.setRows([members[1]])
    view.setRows(members)

    expect(screen.getByRole('button', { name: "Open Ada Lovelace's card" })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByLabelText(/^First name/)).not.toBeInTheDocument()
    expect(document.activeElement).toBe(document.body)
  })

  it('hands focus back to the row button when the open row is closed', async () => {
    const user = userEvent.setup()
    renderMembers()

    await user.click(screen.getByRole('button', { name: "Open Ada Lovelace's card" }))
    await user.click(screen.getByRole('button', { name: 'Close' }))

    expect(screen.queryByLabelText(/^First name/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: "Open Ada Lovelace's card" })).toHaveFocus()
  })

  it('keeps the open row while it has unsaved changes, and focuses its Discard changes button', async () => {
    const user = userEvent.setup()
    renderMembers()

    await user.click(screen.getByRole('button', { name: "Open Ada Lovelace's card" }))
    await user.type(screen.getByLabelText(/^First name/), 'X')
    await user.click(screen.getByRole('button', { name: "Open Alan Turing's card" }))

    expect(screen.getByLabelText(/^First name/)).toHaveValue('AdaX')
    expect(screen.getByRole('button', { name: 'Discard changes' })).toHaveFocus()
  })

  it('switches to cards when the breakpoint changes and no row has changes', () => {
    const { setRows } = renderMembers()

    breakpoint.cards = true
    setRows([...members])

    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.getByText('Select all')).toBeInTheDocument()
  })

  it('keeps the typed edits when the layout switches to cards while the row has changes', async () => {
    const user = userEvent.setup()
    const { setRows } = renderMembers()

    await user.click(screen.getByRole('button', { name: "Open Ada Lovelace's card" }))
    await user.type(screen.getByLabelText(/^First name/), 'X')
    breakpoint.cards = true
    setRows([...members])

    expect(screen.getByRole('table')).toBeInTheDocument()
    expect(screen.getByLabelText(/^First name/)).toHaveValue('AdaX')
    expect(screen.getByRole('button', { name: 'Discard changes' })).toBeInTheDocument()
  })

  it('opens another row once the changes are discarded', async () => {
    const user = userEvent.setup()
    renderMembers()

    await user.click(screen.getByRole('button', { name: "Open Ada Lovelace's card" }))
    await user.type(screen.getByLabelText(/^First name/), 'X')
    await user.click(screen.getByRole('button', { name: "Open Alan Turing's card" }))
    await user.click(screen.getByRole('button', { name: 'Discard changes' }))
    await user.click(screen.getByRole('button', { name: "Open Alan Turing's card" }))

    expect(screen.getByLabelText(/^First name/)).toHaveValue('Alan')
  })

  it('adds a member in a new row above the first member, with its name field focused', async () => {
    const user = userEvent.setup()
    renderMembers()

    await addOneByHand(user)

    const newRow = screen.getByText('New member')
    expect(newRow.compareDocumentPosition(screen.getByRole('button', { name: "Open Ada Lovelace's card" }))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    )
    expect(screen.getByLabelText(/^First name/)).toHaveFocus()
  })

  it('keeps the new row with unsaved text open, and focuses its Discard changes button', async () => {
    const user = userEvent.setup()
    renderMembers()

    await addOneByHand(user)
    await user.type(screen.getByLabelText(/^First name/), 'Grace')
    await user.click(screen.getByRole('button', { name: "Open Ada Lovelace's card" }))

    expect(screen.getByLabelText(/^First name/)).toHaveValue('Grace')
    expect(screen.getByRole('button', { name: 'Discard changes' })).toHaveFocus()
  })

  it('closes a clean new row on Escape, and hands focus back to the Add members button', async () => {
    const user = userEvent.setup()
    renderMembers()

    await addOneByHand(user)
    await user.keyboard('{Escape}')

    expect(screen.queryByText('New member')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add members' })).toHaveFocus()
  })

  it('removes only the deleted member from the selection when deleting from its open row', async () => {
    const user = userEvent.setup()
    renderMembers()

    await user.click(screen.getByRole('checkbox', { name: 'Select Ada Lovelace' }))
    await user.click(screen.getByRole('checkbox', { name: 'Select Alan Turing' }))
    expect(screen.getByText('2 selected')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: "Open Ada Lovelace's card" }))
    // The selection bar has a Delete button too; the row's is the one inside its form
    const rowDelete = screen.getAllByRole('button', { name: 'Delete' }).find((button) => button.closest('form'))
    await user.click(rowDelete)
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete member' }))

    expect(await screen.findByText('1 selected')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Select Ada Lovelace' })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Select Alan Turing' })).toBeChecked()
  })

  it('moves focus to the list after deleting the open member, not to the page body', async () => {
    const user = userEvent.setup()
    // Focus scrolls the list into view, which would jump a page scrolled down to the top
    const focus = vi.spyOn(HTMLElement.prototype, 'focus')
    renderMembers()

    await user.click(screen.getByRole('button', { name: "Open Ada Lovelace's card" }))
    const rowDelete = screen.getAllByRole('button', { name: 'Delete' }).find((button) => button.closest('form'))
    await user.click(rowDelete)
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete member' }))

    await waitFor(() => expect(screen.queryByLabelText(/^First name/)).not.toBeInTheDocument())
    expect(document.activeElement).not.toBe(document.body)
    expect(document.activeElement).toContainElement(screen.getByRole('table'))
    expect(focus).toHaveBeenLastCalledWith({ preventScroll: true })
    focus.mockRestore()
  })

  it('moves focus to the list after deleting the open member from its card on mobile', async () => {
    const user = userEvent.setup()
    setDesktop(false)
    renderMembers()

    await user.click(screen.getByRole('button', { name: "Open Ada Lovelace's card" }))
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete member' }))

    await waitFor(() => expect(screen.queryByLabelText(/^First name/)).not.toBeInTheDocument())
    expect(document.activeElement).not.toBe(document.body)
    expect(document.activeElement).toContainElement(screen.getByText('Select all'))
  })
})

// Placeholder rows are the previous page or sort, kept on screen while the requested one loads.
// Selecting or acting on them would target members the user is no longer looking at.
describe('MembersTable placeholder rows', () => {
  const placeholder = { isFetching: true, isPlaceholderData: true }

  const expectRowsLocked = (locked: boolean) => {
    const [selectAll, ...rowCheckboxes] = screen.getAllByRole('checkbox')
    const expandButtons = screen.getAllByRole('button', { name: /^Open / })
    expect(rowCheckboxes).toHaveLength(members.length)
    expect(expandButtons).toHaveLength(members.length)
    // Row controls sit in a container that is inert while locked, so they can't be focused or clicked.
    for (const control of [...rowCheckboxes, ...expandButtons]) {
      expect(control.closest('[inert]') !== null).toBe(locked)
    }
    // The select-all headers sit outside that container, so they are disabled instead.
    if (locked) expect(selectAll).toBeDisabled()
    else expect(selectAll).toBeEnabled()
  }

  it('locks selection and row actions in the table while the requested rows load', () => {
    setDesktop(true)
    renderMembers('/admin/memberbase/members/2', placeholder)

    expectRowsLocked(true)
  })

  it('locks selection and row actions in the mobile cards too', () => {
    setDesktop(false)
    renderMembers('/admin/memberbase/members/2', placeholder)

    expectRowsLocked(true)
  })

  it('marks the rows busy during a same-key refetch, without locking an open row menu or drawer', () => {
    setDesktop(true)
    renderMembers('/admin/memberbase/members/2', { isFetching: true })

    expectRowsLocked(false)
    expect(screen.getByRole('cell', { name: 'Ada' }).closest('tbody')).toHaveAttribute('aria-busy', 'true')
  })

  it('frees them again once the rows are the requested ones', () => {
    setDesktop(true)
    renderMembers('/admin/memberbase/members/2')

    expectRowsLocked(false)
    expect(screen.getByRole('cell', { name: 'Ada' }).closest('tbody')).not.toHaveAttribute('aria-busy')
  })
})

describe('MembersTable import job', () => {
  afterEach(() => {
    localStorage.clear()
    auth.currentAddress = undefined
  })

  it('follows the signed-in account when it changes', () => {
    localStorage.setItem('memberbaseImportJobId:0xaaa', 'job-a')
    localStorage.setItem('memberbaseImportJobId:0xbbb', 'job-b')
    auth.currentAddress = '0xAAA'
    const { setRows } = renderMembers()

    expect(importProgress).toHaveBeenLastCalledWith(expect.objectContaining({ jobId: 'job-a' }))

    auth.currentAddress = '0xBBB'
    // A new array re-renders the route, as a refetch would; the router keeps its state
    setRows([...members])

    expect(importProgress).toHaveBeenLastCalledWith(expect.objectContaining({ jobId: 'job-b' }))
  })
})

describe('MembersTable selection resets', () => {
  afterEach(() => {
    outletContext.debouncedSearch = ''
  })

  it('clears the selection when the debounced search changes', async () => {
    setDesktop(true)
    const user = userEvent.setup()
    const view = renderMembers()

    await user.click(screen.getByRole('checkbox', { name: 'Select Ada Lovelace' }))
    expect(screen.getByText('1 selected')).toBeInTheDocument()

    outletContext.debouncedSearch = 'Ada'
    act(() => view.setRows([...members]))

    expect(screen.queryByText('1 selected')).not.toBeInTheDocument()
  })
})
