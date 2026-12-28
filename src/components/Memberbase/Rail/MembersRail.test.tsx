import { act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createTestMemoryRouter, render, screen, TestRouterProvider, waitFor, within } from '~src/test-utils'
import { MembersRail } from './MembersRail'

const groupsQuery = vi.hoisted(() => ({ censuses: [] as unknown[] }))
const reviewQuery = vi.hoisted(() => ({ total: 0 as number | undefined }))
const mocks = vi.hoisted(() => ({ create: vi.fn(), toast: vi.fn() }))

vi.mock('~components/Toast', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~components/Toast')>()),
  useToast: () => mocks.toast,
}))

vi.mock('~components/Pricing/useBuyRoomAction', () => ({ useBuyRoomAction: () => () => undefined }))

vi.mock('~src/queries/groups', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/groups')>()
  return {
    ...actual,
    useCreateGroup: () => ({ mutateAsync: mocks.create }),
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

vi.mock('~src/queries/member-imports', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/member-imports')>()
  return { ...actual, useReviewCount: () => ({ total: reviewQuery.total }) }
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
  return { router, rerenderRail }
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

describe('MembersRail review entry', () => {
  afterEach(() => {
    reviewQuery.total = 0
  })

  it('is not listed while nothing waits for a look', () => {
    reviewQuery.total = 0
    renderRail()

    expect(screen.queryByRole('link', { name: /To review/ })).not.toBeInTheDocument()
  })

  it('marks the queue count as pending work with the warning tone', () => {
    reviewQuery.total = 8
    renderRail()

    const entry = screen.getByRole('link', { name: /To review.*8/ })
    expect(within(entry).getByText('8')).toHaveAttribute('data-tone', 'warning')
  })

  it('lists the queue with its count, linking to the review view', () => {
    reviewQuery.total = 8
    renderRail()

    const entry = screen.getByRole('link', { name: /To review.*8/ })
    expect(entry).toHaveAttribute('href', '/admin/memberbase/members/1?view=review')
    expect(entry).not.toHaveAttribute('aria-current')
  })

  it('marks the entry as the current page while the queue is open, and All members is not', () => {
    reviewQuery.total = 2
    renderRail('/admin/memberbase/members/1?view=review')

    expect(screen.getByRole('link', { name: /To review/ })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: /All members/ })).not.toHaveAttribute('aria-current')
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

describe('MembersRail census creation', () => {
  beforeEach(() => {
    mocks.create.mockReset().mockResolvedValue({ id: 'g-new', membersCount: 0 })
    mocks.toast.mockReset()
  })

  afterEach(() => {
    groupsQuery.censuses = []
  })

  it('creates an empty census from the name typed under the list', async () => {
    const user = userEvent.setup()
    groupsQuery.censuses = [census('c1', 'Board')]
    const { router } = renderRail()

    await user.type(screen.getByRole('textbox', { name: 'New census name' }), '  Autumn   assembly ')
    await user.click(screen.getByRole('button', { name: 'Create' }))

    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1))
    expect(mocks.create).toHaveBeenCalledWith({ title: 'Autumn assembly', memberIDs: [] })
    expect(router.state.location.search).toBe('?census=g-new')
    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'You created the census "Autumn assembly". It has no members yet.',
        type: 'success',
      })
    )
  })

  it('refuses a name another census already has, without creating it', async () => {
    const user = userEvent.setup()
    groupsQuery.censuses = [census('c1', 'Board')]
    renderRail()

    await user.type(screen.getByRole('textbox', { name: 'New census name' }), 'board')
    await user.click(screen.getByRole('button', { name: 'Create' }))

    expect(await screen.findByText('You already have a census with this name.')).toBeInTheDocument()
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('keeps the name and shows the error when the backend refuses the census', async () => {
    const user = userEvent.setup()
    mocks.create.mockRejectedValue(new Error('refused'))
    renderRail()

    await user.type(screen.getByRole('textbox', { name: 'New census name' }), 'Autumn')
    await user.click(screen.getByRole('button', { name: 'Create' }))

    await waitFor(() =>
      expect(mocks.toast).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Could not create the census', type: 'error' })
      )
    )
    expect(screen.getByRole('textbox', { name: 'New census name' })).toHaveValue('Autumn')
  })
})
