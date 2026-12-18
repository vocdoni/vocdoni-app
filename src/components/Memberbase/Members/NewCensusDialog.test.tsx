import userEvent from '@testing-library/user-event'
import { createTestMemoryRouter, render, screen, TestRouterProvider, waitFor } from '~src/test-utils'
import type { Group } from '~src/queries/groups'
import type { MemberLabel } from '~src/queries/labels'
import { NewCensusDialog } from './NewCensusDialog'
import { type BulkSelection } from './useBulkSelection'

const mocks = vi.hoisted(() => ({
  censuses: [] as Group[],
  labels: [] as MemberLabel[],
  create: vi.fn(),
  duplicate: vi.fn(),
  resetSelectedRows: vi.fn(),
  toast: vi.fn(),
}))

vi.mock('~src/queries/groups', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/groups')>()
  return {
    ...actual,
    useAllGroups: () => ({ data: { censuses: mocks.censuses, autoGroup: undefined } }),
    useCreateGroup: () => ({ mutateAsync: mocks.create }),
    useDuplicateGroup: () => ({ mutateAsync: mocks.duplicate }),
  }
})

vi.mock('~src/queries/labels', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/labels')>()
  return { ...actual, useLabels: () => ({ data: { labels: mocks.labels, max: 10 } }) }
})

vi.mock('~src/queries/members', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/members')>()
  return { ...actual, useMembersCount: () => ({ total: 12 }) }
})

vi.mock('../TableProvider', () => ({
  useTable: () => ({
    selectedRows: [{ id: 'm1' }, { id: 'm2' }],
    resetSelectedRows: mocks.resetSelectedRows,
  }),
}))

vi.mock('~components/Toast', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~components/Toast')>()),
  useToast: () => mocks.toast,
}))
vi.mock('~components/Pricing/useBuyRoomAction', () => ({ useBuyRoomAction: () => () => undefined }))

const census = (id: string, title: string, membersCount: number): Group => ({
  id,
  title,
  description: '',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  censusIds: [],
  membersCount,
})

const label = (id: string, name: string, membersCount: number): MemberLabel => ({
  id,
  name,
  membersCount,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
})

const rowsSelection: BulkSelection = {
  count: 2,
  matching: 2,
  allMatching: false,
  filter: {},
  unfiltered: true,
  ids: ['m1', 'm2'],
  complete: true,
  tooMany: false,
  canSelectAll: false,
  resolving: false,
  failed: false,
  retry: () => undefined,
  requestIds: () => undefined,
}

const renderDialog = (selection: BulkSelection = rowsSelection) => {
  const onClose = vi.fn()
  const router = createTestMemoryRouter(
    [{ path: '*', element: <NewCensusDialog isOpen onClose={onClose} selection={selection} /> }],
    { initialEntries: ['/admin/memberbase/members/1'] }
  )
  render(<TestRouterProvider router={router} />)
  return { router, onClose }
}

const submit = () => userEvent.click(screen.getByRole('button', { name: 'Create census' }))

describe('NewCensusDialog', () => {
  beforeEach(() => {
    mocks.censuses = [census('c1', 'Board', 3)]
    mocks.labels = [label('l1', 'Volunteers', 4), label('l2', 'Empty', 0)]
    mocks.create.mockReset().mockResolvedValue({ id: 'g-new', membersCount: 2 })
    mocks.duplicate.mockReset().mockResolvedValue('g-new')
    mocks.resetSelectedRows.mockReset()
    mocks.toast.mockReset()
  })

  it('asks for a name before creating anything', async () => {
    renderDialog()
    await submit()

    expect(await screen.findByText('The census needs a name.')).toBeInTheDocument()
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('refuses a name another census already has, ignoring case', async () => {
    const user = userEvent.setup()
    renderDialog()
    await user.type(screen.getByRole('textbox', { name: 'Census name' }), 'board')
    await submit()

    expect(await screen.findByText('You already have a census with this name.')).toBeInTheDocument()
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('starts from the selection by default, with its member ids', async () => {
    const user = userEvent.setup()
    renderDialog()
    await user.type(screen.getByRole('textbox', { name: 'Census name' }), '  Autumn   assembly ')
    await submit()

    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1))
    expect(mocks.create).toHaveBeenCalledWith({ title: 'Autumn assembly', memberIDs: ['m1', 'm2'] })
  })

  it('starts from the filter when every matching member is selected', async () => {
    const user = userEvent.setup()
    renderDialog({ ...rowsSelection, allMatching: true, filter: { labels: ['l1'] }, unfiltered: false, count: 4 })
    await user.type(screen.getByRole('textbox', { name: 'Census name' }), 'Autumn')
    await submit()

    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1))
    expect(mocks.create).toHaveBeenCalledWith({ title: 'Autumn', filter: { labels: ['l1'] } })
  })

  it('starts from the import when every member of a tracked import is selected', async () => {
    const user = userEvent.setup()
    renderDialog({ ...rowsSelection, allMatching: true, filter: { importId: 'i1' }, unfiltered: false, count: 4 })
    await user.type(screen.getByRole('textbox', { name: 'Census name' }), 'Autumn')
    await submit()

    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1))
    expect(mocks.create).toHaveBeenCalledWith({ title: 'Autumn', filter: { importId: 'i1' } })
  })

  it('starts from all members when every member is selected with no filter', async () => {
    const user = userEvent.setup()
    renderDialog({ ...rowsSelection, allMatching: true, count: 12, matching: 12 })
    await user.type(screen.getByRole('textbox', { name: 'Census name' }), 'Autumn')
    await submit()

    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1))
    expect(mocks.create).toHaveBeenCalledWith({ title: 'Autumn', includeAllMembers: true })
  })

  it('starts from all members when chosen', async () => {
    const user = userEvent.setup()
    renderDialog()
    await user.type(screen.getByRole('textbox', { name: 'Census name' }), 'Autumn')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Start with' }), 'all')
    await submit()

    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1))
    expect(mocks.create).toHaveBeenCalledWith({ title: 'Autumn', includeAllMembers: true })
  })

  it('duplicates the members of a census when chosen', async () => {
    const user = userEvent.setup()
    renderDialog()
    await user.type(screen.getByRole('textbox', { name: 'Census name' }), 'Autumn')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Start with' }), 'census:c1')
    await submit()

    await waitFor(() => expect(mocks.duplicate).toHaveBeenCalledTimes(1))
    expect(mocks.duplicate).toHaveBeenCalledWith({ groupId: 'c1', title: 'Autumn' })
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('starts from no members when chosen', async () => {
    const user = userEvent.setup()
    renderDialog()
    await user.type(screen.getByRole('textbox', { name: 'Census name' }), 'Autumn')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Start with' }), 'none')
    await submit()

    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1))
    expect(mocks.create).toHaveBeenCalledWith({ title: 'Autumn', memberIDs: [] })
  })

  it('says a census with no members has none yet', async () => {
    const user = userEvent.setup()
    mocks.create.mockResolvedValue({ id: 'g-new', membersCount: 0 })
    renderDialog()
    await user.type(screen.getByRole('textbox', { name: 'Census name' }), 'Autumn')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Start with' }), 'none')
    await submit()

    await waitFor(() =>
      expect(mocks.toast).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'You created the census "Autumn". It has no members yet.', type: 'success' })
      )
    )
  })

  it('starts from the members of a label, sending the filter only', async () => {
    const user = userEvent.setup()
    renderDialog()
    await user.type(screen.getByRole('textbox', { name: 'Census name' }), 'Autumn')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Start with' }), 'label:l1')
    await submit()

    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1))
    expect(mocks.create).toHaveBeenCalledWith({ title: 'Autumn', filter: { labels: ['l1'] } })
  })

  it('offers no label without members', () => {
    renderDialog()

    expect(screen.getByRole('option', { name: 'Label "Empty"' })).toBeDisabled()
    expect(screen.getByRole('option', { name: 'Label "Volunteers"' })).toBeEnabled()
  })

  it('opens the new census and clears the selection', async () => {
    const user = userEvent.setup()
    const { router, onClose } = renderDialog()
    await user.type(screen.getByRole('textbox', { name: 'Census name' }), 'Autumn')
    await submit()

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(router.state.location.search).toBe('?census=g-new')
    expect(mocks.resetSelectedRows).toHaveBeenCalledTimes(1)
    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'You created the census "Autumn". It has 2 members.', type: 'success' })
    )
  })

  it('creates once when Enter is pressed again before the first create returns', async () => {
    const user = userEvent.setup()
    mocks.create.mockReturnValue(new Promise(() => {}))
    renderDialog()
    await user.type(screen.getByRole('textbox', { name: 'Census name' }), 'Autumn{Enter}{Enter}')

    await waitFor(() => expect(mocks.create).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(mocks.create).toHaveBeenCalledTimes(1)
  })
})
