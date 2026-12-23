import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { MemberNewForm } from '~components/Memberbase/Members/MemberNewRow'
import { useTable } from '~components/Memberbase/TableProvider'
import { createTestMemoryRouter, render, TestRouterProvider } from '~src/test-utils'
import Members from './members'

const hoisted = vi.hoisted(() => ({
  paginated: vi.fn((..._args: unknown[]) => ({
    data: undefined,
    isLoading: false,
    isFetching: false,
    isPlaceholderData: false,
    error: null,
  })),
  groups: { data: { censuses: [], autoGroup: undefined }, isSuccess: true },
  labels: { data: undefined as { labels: { id: string }[] } | undefined, isFetching: false },
}))

vi.mock('react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router')>()),
  useOutletContext: () => ({ debouncedSearch: '' }),
}))

vi.mock('~src/queries/members', () => ({
  MEMBERS_PAGE_SIZE: 25,
  useUrlPagination: () => ({ page: 1, limit: 25 }),
  usePaginatedMembers: (options: unknown) => hoisted.paginated(options),
  useAddMembers: () => ({ mutate: vi.fn(), isPending: false }),
  useEditMember: () => ({ mutate: vi.fn(), isPending: false }),
  useInvalidateMembers: () => () => Promise.resolve([]),
  useRefetchMemberList: () => () => Promise.resolve([]),
}))

vi.mock('~src/queries/labels', () => ({
  useLabels: () => hoisted.labels,
}))

vi.mock('~src/queries/groups', () => ({
  useAllGroups: () => hoisted.groups,
  useGroup: () => ({ data: undefined }),
  useUpdateGroup: () => ({ mutateAsync: vi.fn() }),
}))

// The new member form's number, email and ID lookups: nothing is taken and no number is suggested here
vi.mock('~src/queries/member-imports', () => ({
  useNextMemberNumber: () => ({ data: undefined }),
  useMemberDuplicates: () => ({ data: undefined }),
  useFetchMemberDuplicates: () => () => Promise.resolve({ duplicates: [] }),
}))

// The table itself is not under test: stand in for it with the member form, which reads its fields
// from the REAL TableProvider the page mounts, and a list of the rows it was given.
vi.mock('~components/Memberbase/Members', () => ({
  default: () => {
    const { data } = useTable()
    return (
      <>
        <MemberNewForm onClose={() => undefined} />
        <ul>
          {data.map((member) => (
            <li key={member.id}>{member.name}</li>
          ))}
        </ul>
      </>
    )
  },
}))

// The toast action needs the router and the signed-in account, which this test does not set up
vi.mock('~components/Pricing/useBuyRoomAction', () => ({
  useBuyRoomAction: () => () => undefined,
}))

const census = (id: string, title: string) => ({ id, title, membersCount: 1 })

describe('members page', () => {
  beforeEach(() => {
    hoisted.groups.data = { censuses: [census('c1', 'Board')], autoGroup: undefined }
    hoisted.groups.isSuccess = true
    hoisted.labels.data = undefined
    hoisted.labels.isFetching = false
  })

  it('gives the member form a password input', async () => {
    render(
      <MemoryRouter>
        <Members />
      </MemoryRouter>
    )

    await userEvent.click(await screen.findByRole('button', { name: 'More details: vote weight and password' }))
    const input = await screen.findByLabelText('Password')
    expect(input).toHaveAttribute('name', 'password')
    expect(input).toHaveAttribute('type', 'password')
  })

  it('lists all members, without a census or label filter, when the URL has none', () => {
    render(
      <MemoryRouter>
        <Members />
      </MemoryRouter>
    )

    expect(hoisted.paginated).toHaveBeenLastCalledWith({
      search: '',
      filter: { labels: [], conditions: [], groupId: undefined, importId: undefined },
      enabled: true,
    })
  })

  it('takes the rows of the census and the labels in the URL from the members endpoint', async () => {
    hoisted.paginated.mockReturnValue({
      data: { members: [{ id: 'm1', name: 'Ada' }], pagination: { totalItems: 1, currentPage: 1, lastPage: 1 } },
      isLoading: false,
      isFetching: false,
      isPlaceholderData: false,
      error: null,
    } as never)
    const router = createTestMemoryRouter([{ path: '*', element: <Members /> }], {
      initialEntries: ['/admin/memberbase/members/1?census=c1&labels=l1,l2'],
    })
    render(<TestRouterProvider router={router} />)

    expect(await screen.findByText('Ada')).toBeInTheDocument()
    expect(hoisted.paginated).toHaveBeenLastCalledWith({
      search: '',
      filter: { labels: ['l1', 'l2'], conditions: [], groupId: 'c1', importId: undefined },
      enabled: true,
    })
    expect(router.state.location.search).toBe('?census=c1&labels=l1,l2')
  })

  it('drops a label that no longer exists from the URL, replacing the entry', async () => {
    hoisted.labels.data = { labels: [{ id: 'l1' }] }
    const router = createTestMemoryRouter([{ path: '*', element: <Members /> }], {
      initialEntries: ['/admin/memberbase/members/1?labels=l1,gone'],
    })
    render(<TestRouterProvider router={router} />)

    await waitFor(() => expect(router.state.location.search).toBe('?labels=l1'))
    expect(router.state.location.pathname).toBe('/admin/memberbase/members/1')
    expect(router.state.historyAction).toBe('REPLACE')
  })

  it('keeps a label until the labels settle', () => {
    hoisted.labels.data = { labels: [{ id: 'l1' }] }
    hoisted.labels.isFetching = true
    const router = createTestMemoryRouter([{ path: '*', element: <Members /> }], {
      initialEntries: ['/admin/memberbase/members/1?labels=l2'],
    })
    render(<TestRouterProvider router={router} />)

    expect(router.state.location.search).toBe('?labels=l2')
  })

  it('falls back to all members, replacing the entry, for a census that is not there', async () => {
    const router = createTestMemoryRouter([{ path: '*', element: <Members /> }], {
      initialEntries: ['/admin/memberbase/members/1?census=gone'],
    })
    render(<TestRouterProvider router={router} />)

    await waitFor(() => expect(router.state.location.search).toBe(''))
    expect(router.state.historyAction).toBe('REPLACE')
  })
})
