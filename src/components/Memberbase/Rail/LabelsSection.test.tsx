import { act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError, ErrorCode } from '~components/Auth/api'
import type { MemberLabel } from '~src/queries/labels'
import { quantity } from '~utils/numbers'
import { createTestMemoryRouter, render, screen, TestRouterProvider, waitFor } from '~src/test-utils'
import { LabelsSection } from './LabelsSection'

const data = vi.hoisted(() => ({
  labels: [] as MemberLabel[],
  max: 10,
  censusLabels: undefined as Record<string, number> | undefined,
}))

const mutations = vi.hoisted(() => ({ create: vi.fn(), rename: vi.fn(), remove: vi.fn() }))

vi.mock('~src/queries/labels', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/labels')>()
  return {
    ...actual,
    useLabels: () => ({ data: { labels: data.labels, max: data.max }, isLoading: false, error: null }),
    useCreateLabel: () => ({ mutateAsync: mutations.create }),
    useRenameLabel: () => ({ mutate: mutations.rename, isPending: false }),
    useDeleteLabel: () => ({ mutate: mutations.remove, isPending: false }),
  }
})

vi.mock('~src/queries/members', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/members')>()
  return { ...actual, useMembersSummary: () => ({ data: { labels: data.censusLabels } }) }
})

vi.mock('~components/Pricing/useBuyRoomAction', () => ({ useBuyRoomAction: () => () => undefined }))

const label = (id: string, name: string, membersCount: number): MemberLabel => ({
  id,
  name,
  membersCount,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
})

const renderSection = (url = '/admin/memberbase/members/1') => {
  const router = createTestMemoryRouter([{ path: '*', element: <LabelsSection /> }], { initialEntries: [url] })
  render(<TestRouterProvider router={router} />)
  return router
}

// A row's name includes its count, so only the start of it is matched.
const row = (name: string) => screen.getByRole('checkbox', { name: new RegExp(`^${name}`) })

describe('LabelsSection', () => {
  beforeEach(() => {
    data.labels = [label('l1', 'Urgent', 3), label('l2', 'Later', 0)]
    data.max = 10
    data.censusLabels = undefined
    mutations.create.mockReset()
  })

  it('shows each label with its organization-wide count and no census count', () => {
    renderSection()

    expect(row('Urgent')).toHaveTextContent(quantity(3))
    expect(row('Later')).toHaveTextContent(quantity(0))
  })

  it('toggles several labels into the members filter in the URL', async () => {
    const user = userEvent.setup()
    const router = renderSection()

    await user.click(row('Urgent'))
    await user.click(row('Later'))

    expect(router.state.location.search).toBe('?labels=l1%2Cl2')
    expect(row('Urgent')).toHaveAttribute('aria-checked', 'true')
    expect(row('Later')).toHaveAttribute('aria-checked', 'true')
  })

  it('counts the labels inside a census from its summary, and shows no count the summary lacks', () => {
    data.censusLabels = { l1: 2 }
    renderSection('/admin/memberbase/members/1?census=c1')

    expect(row('Urgent')).toHaveTextContent(quantity(2))
    expect(row('Later')).toHaveTextContent(/^Later$/)
  })

  it('shows the empty hint and no edit toggle with no labels', () => {
    data.labels = []
    renderSection()

    expect(screen.getByText('You have no labels yet. Create the first one below.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit labels' })).not.toBeInTheDocument()
  })

  it('replaces the create field with the limit note at the maximum', () => {
    data.labels = Array.from({ length: 10 }, (_, index) => label(`l${index}`, `Label ${index}`, 0))
    renderSection()

    expect(screen.queryByRole('textbox', { name: 'New label name' })).not.toBeInTheDocument()
    expect(
      screen.getByText('You already have 10 labels, the maximum. To create one, delete one first.')
    ).toBeInTheDocument()
  })

  it('moves focus to the edit toggle when a create reaches the limit', async () => {
    const user = userEvent.setup()
    data.labels = Array.from({ length: 9 }, (_, index) => label(`l${index}`, `Label ${index}`, 0))
    let resolveCreate: (created: MemberLabel) => void = () => undefined
    mutations.create.mockImplementation(() => new Promise<MemberLabel>((resolve) => (resolveCreate = resolve)))
    const router = renderSection()

    await user.type(screen.getByRole('textbox', { name: 'New label name' }), 'Tenth{Enter}')
    // The create settles first; the refetched list reaches the limit afterwards, as in the app.
    await act(async () => resolveCreate(label('l9', 'Tenth', 0)))
    data.labels = [...data.labels, label('l9', 'Tenth', 0)]
    await act(async () => router.navigate('/admin/memberbase/members/1?refetch=1'))

    expect(screen.getByRole('button', { name: 'Edit labels' })).toHaveFocus()
  })

  it('marks the edit toggle as pressed while in edit mode', async () => {
    const user = userEvent.setup()
    renderSection()

    await user.click(screen.getByRole('button', { name: 'Edit labels' }))

    expect(screen.getByRole('button', { name: 'Done, back to the list' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('explains a duplicate name the server refuses (40909) and keeps the typed name', async () => {
    const user = userEvent.setup()
    mutations.create.mockRejectedValue(
      new ApiError(
        { error: 'raw backend message', code: ErrorCode.LabelNameAlreadyExists },
        new Response(null, { status: 409 })
      )
    )
    renderSection()

    const input = screen.getByRole('textbox', { name: 'New label name' })
    await user.type(input, 'Fresh{Enter}')

    expect(await screen.findByText('You already have a label with this name.')).toBeInTheDocument()
    expect(input).toHaveValue('Fresh')
  })

  it('explains the label limit the server refuses (40189) and keeps the typed name', async () => {
    const user = userEvent.setup()
    mutations.create.mockRejectedValue(
      new ApiError(
        { error: 'raw backend message', code: ErrorCode.MaxLabelsReached },
        new Response(null, { status: 400 })
      )
    )
    renderSection()

    const input = screen.getByRole('textbox', { name: 'New label name' })
    await user.type(input, 'Fresh{Enter}')

    expect(
      await screen.findByText('You have reached the limit of labels. Delete one to create another.')
    ).toBeInTheDocument()
    expect(input).toHaveValue('Fresh')
  })

  it('refuses a name that clashes with an existing label, ignoring accents and case', async () => {
    const user = userEvent.setup()
    renderSection()

    await user.type(screen.getByRole('textbox', { name: 'New label name' }), 'URGENT{Enter}')

    expect(await screen.findByText('You already have a label with this name.')).toBeInTheDocument()
    expect(mutations.create).not.toHaveBeenCalled()
  })

  it('refuses a name longer than 28 characters', async () => {
    const user = userEvent.setup()
    renderSection()

    await user.type(screen.getByRole('textbox', { name: 'New label name' }), `${'a'.repeat(29)}{Enter}`)

    expect(await screen.findByText('The name is too long. Keep it to 28 characters or fewer.')).toBeInTheDocument()
    expect(mutations.create).not.toHaveBeenCalled()
  })

  it('sends the typed name and clears the field once it is created', async () => {
    const user = userEvent.setup()
    mutations.create.mockResolvedValue(label('l3', 'Fresh', 0))
    renderSection()

    const input = screen.getByRole('textbox', { name: 'New label name' })
    await user.type(input, 'Fresh{Enter}')

    expect(mutations.create).toHaveBeenCalledTimes(1)
    expect(mutations.create).toHaveBeenCalledWith('Fresh')
    await waitFor(() => expect(input).toHaveValue(''))
  })
})
