import userEvent from '@testing-library/user-event'
import { render, screen, waitFor } from '~src/test-utils'
import type { MemberLabel } from '~src/queries/labels'
import { BulkLabelsPopover } from './BulkLabelsPopover'
import { type BulkSelection } from './useBulkSelection'

const mocks = vi.hoisted(() => ({
  labels: [] as MemberLabel[],
  rows: [] as { id: string; labels?: string[] }[],
  summary: undefined as { labels?: Record<string, number> } | undefined,
  assign: vi.fn(),
  toast: vi.fn(),
}))

vi.mock('~src/queries/labels', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/labels')>()
  return {
    ...actual,
    useLabels: () => ({ data: { labels: mocks.labels, max: 10 } }),
    useAssignLabels: () => ({ mutateAsync: mocks.assign, isPending: false }),
    useCreateLabel: () => ({ mutateAsync: vi.fn(), isPending: false }),
  }
})

vi.mock('~src/queries/members', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/members')>()
  return { ...actual, useMembersSummary: () => ({ data: mocks.summary }) }
})

vi.mock('../TableProvider', () => ({
  useTable: () => ({ selectedRows: mocks.rows }),
}))

vi.mock('~components/Toast', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~components/Toast')>()),
  useToast: () => mocks.toast,
}))

const label = (id: string, name: string, membersCount: number): MemberLabel => ({
  id,
  name,
  membersCount,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
})

const rowsSelection = (ids: string[]): BulkSelection => ({
  count: ids.length,
  matching: ids.length,
  allMatching: false,
  filter: {},
  unfiltered: true,
  ids,
  complete: true,
  tooMany: false,
  canSelectAll: false,
})

const openPopover = async () => {
  await userEvent.click(screen.getByRole('button', { name: 'Labels' }))
}

describe('BulkLabelsPopover', () => {
  beforeEach(() => {
    mocks.labels = [label('l1', 'Board', 1), label('l2', 'Volunteers', 0)]
    mocks.rows = [
      { id: 'm1', labels: ['l1'] },
      { id: 'm2', labels: [] },
    ]
    mocks.summary = undefined
    mocks.assign.mockReset().mockResolvedValue({ matched: 2, labels: [{ id: 'l1', added: 1, removed: 0 }] })
    mocks.toast.mockReset()
  })

  it('shows how many of the selected members have each label', async () => {
    render(<BulkLabelsPopover selection={rowsSelection(['m1', 'm2'])} />)
    await openPopover()

    expect(await screen.findByText('1 of 2 have it')).toBeInTheDocument()
    expect(screen.getByText('None has it')).toBeInTheDocument()
  })

  it('adds a label to the selection when not every member has it, and says how many already had it', async () => {
    const user = userEvent.setup()
    render(<BulkLabelsPopover selection={rowsSelection(['m1', 'm2'])} />)
    await openPopover()
    await user.click(await screen.findByRole('checkbox', { name: 'Board' }))

    await waitFor(() => expect(mocks.toast).toHaveBeenCalledTimes(1))
    expect(mocks.assign).toHaveBeenCalledWith({ add: ['l1'], memberIds: ['m1', 'm2'] })
    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'You added "Board" to 1 member. The other 1 already had it.',
        action: expect.objectContaining({ label: 'Undo' }),
      })
    )
  })

  it('removes a label from every selected member when all of them have it', async () => {
    const user = userEvent.setup()
    mocks.rows = [
      { id: 'm1', labels: ['l1'] },
      { id: 'm2', labels: ['l1'] },
    ]
    mocks.assign.mockResolvedValue({ matched: 2, labels: [{ id: 'l1', added: 0, removed: 2 }] })
    render(<BulkLabelsPopover selection={rowsSelection(['m1', 'm2'])} />)
    await openPopover()
    await user.click(await screen.findByRole('checkbox', { name: 'Board' }))

    await waitFor(() => expect(mocks.toast).toHaveBeenCalledTimes(1))
    expect(mocks.assign).toHaveBeenCalledWith({ remove: ['l1'], memberIds: ['m1', 'm2'] })
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'You removed "Board" from 2 members.' }))
  })

  it('undoes exactly the members that changed', async () => {
    const user = userEvent.setup()
    render(<BulkLabelsPopover selection={rowsSelection(['m1', 'm2'])} />)
    await openPopover()
    await user.click(await screen.findByRole('checkbox', { name: 'Board' }))
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledTimes(1))

    const undo = mocks.toast.mock.calls[0][0].action.onClick
    await undo()

    expect(mocks.assign).toHaveBeenNthCalledWith(2, { remove: ['l1'], memberIds: ['m2'] })
  })

  it('sends the filter and offers no undo when every matching member is selected', async () => {
    const user = userEvent.setup()
    mocks.summary = { labels: { l1: 3 } }
    mocks.assign.mockResolvedValue({ matched: 5, labels: [{ id: 'l1', added: 2, removed: 0 }] })
    const selection: BulkSelection = { ...rowsSelection([]), allMatching: true, count: 5, matching: 5 }
    render(<BulkLabelsPopover selection={selection} />)
    await openPopover()
    await user.click(await screen.findByRole('checkbox', { name: 'Board' }))

    await waitFor(() => expect(mocks.toast).toHaveBeenCalledTimes(1))
    expect(mocks.assign).toHaveBeenCalledWith({ add: ['l1'], filter: {} })
    expect(mocks.toast.mock.calls[0][0].action).toBeUndefined()
  })
})
