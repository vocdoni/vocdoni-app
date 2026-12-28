import { screen } from '@testing-library/react'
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
}))

vi.mock('react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router')>()),
  useOutletContext: () => ({ debouncedSearch: '' }),
}))

vi.mock('~src/queries/members', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/members')>()
  return { ...actual, usePaginatedMembers: (options: unknown) => hoisted.paginated(options) }
})

vi.mock('~src/queries/labels', () => ({ useLabels: () => ({ data: undefined, isFetching: false }) }))

vi.mock('~src/queries/groups', () => ({
  useAllGroups: () => ({ data: { censuses: [], autoGroup: undefined }, isSuccess: true, isFetching: false }),
}))

// The table is not under test here: the page only decides which list it shows and with which filter
vi.mock('~components/Memberbase/Members', () => ({ default: () => <p>Members table</p> }))
vi.mock('~components/Memberbase/Members/ReviewQueue', () => ({ ReviewQueue: () => <p>Review queue</p> }))

describe('members page views', () => {
  it('lists the members one tracked import added, from ?import=', () => {
    const router = createTestMemoryRouter([{ path: '*', element: <Members /> }], {
      initialEntries: ['/admin/memberbase/members/1?import=imp1'],
    })
    render(<TestRouterProvider router={router} />)

    expect(screen.getByText('Members table')).toBeInTheDocument()
    expect(hoisted.paginated).toHaveBeenLastCalledWith({
      search: '',
      filter: { labels: [], conditions: [], groupId: undefined, importId: 'imp1' },
      enabled: true,
    })
  })

  it('shows the review queue instead of the members at ?view=review, and reads no member list', () => {
    const router = createTestMemoryRouter([{ path: '*', element: <Members /> }], {
      initialEntries: ['/admin/memberbase/members/1?view=review'],
    })
    render(<TestRouterProvider router={router} />)

    expect(screen.getByText('Review queue')).toBeInTheDocument()
    expect(screen.queryByText('Members table')).not.toBeInTheDocument()
    expect(hoisted.paginated).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: false }))
  })
})
