import { act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createTestMemoryRouter, render, screen, TestRouterProvider } from '~src/test-utils'
import { MembersRail } from './MembersRail'

const groupsQuery = vi.hoisted(() => ({ censuses: [] as unknown[] }))

vi.mock('~components/Pricing/useBuyRoomAction', () => ({ useBuyRoomAction: () => () => undefined }))

vi.mock('~src/queries/groups', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/groups')>()
  return {
    ...actual,
    useUpdateGroup: () => ({ mutate: vi.fn(), isPending: false }),
    useDuplicateGroup: () => ({ mutate: vi.fn(), isPending: false }),
    useDeleteGroup: () => ({ mutate: vi.fn(), isPending: false }),
    useAllGroups: () => ({
      data: { censuses: groupsQuery.censuses, autoGroup: undefined },
      isLoading: false,
      error: null,
    }),
  }
})

vi.mock('~src/queries/members', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/members')>()
  return { ...actual, useMembersCount: () => ({ total: 10 }), useMembersSummary: () => ({ data: undefined }) }
})

// The labels section reads the labels and the census summary; no labels are needed for these tests.
vi.mock('~src/queries/labels', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/labels')>()
  return {
    ...actual,
    useLabels: () => ({ data: undefined, isLoading: false, error: null }),
    useCreateLabel: () => ({ mutateAsync: vi.fn() }),
  }
})

const census = (id: string, title: string) => ({
  id,
  title,
  description: '',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  censusIds: [],
  membersCount: 3,
})

// The route element is fixed, so a navigation (not a rerender) makes the rail read the mocked query again.
const renderRail = (path = '/admin/memberbase/members/1') => {
  const router = createTestMemoryRouter([{ path: '*', element: <MembersRail /> }], {
    initialEntries: [path],
  })
  render(<TestRouterProvider router={router} />)
  let visit = 0
  const rerenderRail = () =>
    act(async () => {
      await router.navigate(`/admin/memberbase/members/1?visit=${++visit}`)
    })
  return { rerenderRail }
}

const editToggle = () => screen.queryByRole('button', { name: /Edit censuses|Done, back to the list/ })

describe('MembersRail links', () => {
  afterEach(() => {
    groupsQuery.censuses = []
  })

  it('links all members and each census to its page, marking the one shown as the current page', () => {
    groupsQuery.censuses = [census('c1', 'Board')]
    renderRail('/admin/memberbase/members/1?census=c1')

    expect(screen.getByRole('link', { name: /All members/ })).toHaveAttribute('href', '/admin/memberbase/members/1')
    expect(screen.getByRole('link', { name: /All members/ })).not.toHaveAttribute('aria-current')
    expect(screen.getByRole('link', { name: /Board/ })).toHaveAttribute('href', '/admin/memberbase/members/1?census=c1')
    expect(screen.getByRole('link', { name: /Board/ })).toHaveAttribute('aria-current', 'page')
  })
})

describe('MembersRail edit mode', () => {
  afterEach(() => {
    groupsQuery.censuses = []
  })

  it('hides the edit toggle with no censuses', () => {
    renderRail()

    expect(editToggle()).not.toBeInTheDocument()
  })

  it('ends edit mode after the last census goes and stays ended when one is added', async () => {
    const user = userEvent.setup()
    groupsQuery.censuses = [census('c1', 'Board')]
    const { rerenderRail } = renderRail()

    await user.click(screen.getByRole('button', { name: 'Edit censuses' }))
    expect(screen.getByRole('button', { name: 'Rename "Board"' })).toBeInTheDocument()

    groupsQuery.censuses = []
    await rerenderRail()
    expect(editToggle()).not.toBeInTheDocument()

    groupsQuery.censuses = [census('c2', 'Assembly')]
    await rerenderRail()
    expect(screen.queryByRole('button', { name: 'Rename "Assembly"' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit censuses' })).toBeInTheDocument()
  })
})
