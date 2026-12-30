import userEvent from '@testing-library/user-event'
import { useEffect } from 'react'
import { ApiError, ErrorCode } from '~components/Auth/api'
import { act, render, screen, waitFor } from '~src/test-utils'
import type { MemberLabel } from '~src/queries/labels'
import { BulkLabelsPopover } from './BulkLabelsPopover'
import { type BulkSelection } from './useBulkSelection'
import { TableProvider, useTable } from '../TableProvider'

const mocks = vi.hoisted(() => ({
  labels: [] as MemberLabel[],
  summary: undefined as { matching: number; labels?: Record<string, number> } | undefined,
  assign: vi.fn(),
  readIds: vi.fn(),
  createLabel: vi.fn(),
  toast: vi.fn(),
}))

vi.mock('~src/queries/labels', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/labels')>()
  return {
    ...actual,
    useLabels: () => ({ data: { labels: mocks.labels, max: 10 } }),
    useAssignLabels: () => ({ mutateAsync: mocks.assign, isPending: false }),
    useCreateLabel: () => ({ mutateAsync: mocks.createLabel, isPending: false }),
  }
})

vi.mock('~src/queries/members', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/members')>()
  return { ...actual, useMembersSummary: () => ({ data: mocks.summary }), useReadMemberIds: () => mocks.readIds }
})

vi.mock('~components/Toast', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~components/Toast')>()),
  useToast: () => mocks.toast,
}))

type Row = { id: string; name: string; labels: string[] }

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
  resolving: false,
  failed: false,
  retry: () => undefined,
  requestIds: () => undefined,
  tooMany: false,
  canSelectAll: false,
})

// Ticks the given rows through the real table, as a user's checkboxes would
const SelectRows = ({ ids }: { ids: string[] }) => {
  const { toggleOne } = useTable()
  // Once per mount: the test ticks the rows it names
  useEffect(() => {
    ids.forEach((id) => toggleOne(id, true))
  }, [])
  return null
}

const renderPopover = (rows: Row[], selection: BulkSelection = rowsSelection(rows.map((row) => row.id))) => {
  const ui = (current: Row[]) => (
    <TableProvider data={current} initialColumns={[]}>
      <SelectRows ids={selection.ids} />
      <BulkLabelsPopover selection={selection} />
    </TableProvider>
  )
  const view = render(ui(rows))
  return { rerenderWith: (next: Row[]) => act(() => view.rerender(ui(next))) }
}

const openPopover = async () => {
  await userEvent.click(screen.getByRole('button', { name: 'Labels' }))
}

describe('BulkLabelsPopover', () => {
  beforeEach(() => {
    mocks.labels = [label('l1', 'Board', 1), label('l2', 'Volunteers', 0)]
    mocks.summary = undefined
    mocks.assign.mockReset()
    mocks.readIds.mockReset().mockResolvedValue({ ids: [], complete: true })
    mocks.createLabel.mockReset()
    mocks.toast.mockReset()
  })

  it('names the dialog after its heading', async () => {
    renderPopover([{ id: 'm1', name: 'Ada', labels: [] }])
    await openPopover()

    expect(await screen.findByRole('dialog', { name: 'Labels of the selected member' })).toBeInTheDocument()
  })

  it.each([
    ['Escape', () => userEvent.keyboard('{Escape}')],
    ['the button that opened it', openPopover],
  ])('closes with %s', async (_, close) => {
    renderPopover([{ id: 'm1', name: 'Ada', labels: [] }])
    await openPopover()
    await screen.findByRole('dialog')

    await close()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('shows how many of the selected members have each label', async () => {
    renderPopover([
      { id: 'm1', name: 'Ada', labels: ['l1'] },
      { id: 'm2', name: 'Bo', labels: [] },
    ])
    await openPopover()

    expect(await screen.findByText('1 of 2 have it')).toBeInTheDocument()
    expect(screen.getByText('None has it')).toBeInTheDocument()
  })

  it('adds a label to the selection when not every member has it, and says how many already had it', async () => {
    const user = userEvent.setup()
    mocks.assign.mockResolvedValue({ matched: 2, labels: [{ id: 'l1', added: 1, removed: 0 }] })
    renderPopover([
      { id: 'm1', name: 'Ada', labels: ['l1'] },
      { id: 'm2', name: 'Bo', labels: [] },
    ])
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
    mocks.assign.mockResolvedValue({ matched: 2, labels: [{ id: 'l1', added: 0, removed: 2 }] })
    renderPopover([
      { id: 'm1', name: 'Ada', labels: ['l1'] },
      { id: 'm2', name: 'Bo', labels: ['l1'] },
    ])
    await openPopover()
    await user.click(await screen.findByRole('checkbox', { name: 'Board' }))

    await waitFor(() => expect(mocks.toast).toHaveBeenCalledTimes(1))
    expect(mocks.assign).toHaveBeenCalledWith({ remove: ['l1'], memberIds: ['m1', 'm2'] })
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'You removed "Board" from 2 members.' }))
  })

  it('sends the right operation on a second click, once the first change is in the selection', async () => {
    const user = userEvent.setup()
    mocks.assign
      .mockResolvedValueOnce({ matched: 2, labels: [{ id: 'l1', added: 2, removed: 0 }] })
      .mockResolvedValueOnce({ matched: 2, labels: [{ id: 'l1', added: 0, removed: 2 }] })
    renderPopover([
      { id: 'm1', name: 'Ada', labels: [] },
      { id: 'm2', name: 'Bo', labels: [] },
    ])
    await openPopover()
    await user.click(await screen.findByRole('checkbox', { name: 'Board' }))
    expect(await screen.findByText('All have it')).toBeInTheDocument()

    await user.click(screen.getByRole('checkbox', { name: 'Board' }))

    await waitFor(() => expect(mocks.assign).toHaveBeenCalledTimes(2))
    expect(mocks.assign).toHaveBeenNthCalledWith(2, { remove: ['l1'], memberIds: ['m1', 'm2'] })
  })

  it('undoes exactly the members that changed, even when one of them was changed elsewhere', async () => {
    const user = userEvent.setup()
    mocks.assign.mockResolvedValue({ matched: 2, labels: [{ id: 'l1', added: 1, removed: 0 }] })
    const { rerenderWith } = renderPopover([
      { id: 'm1', name: 'Ada', labels: [] },
      { id: 'm2', name: 'Bo', labels: [] },
    ])
    // m1 gets the label from another row's toggle; the list reloads with it
    rerenderWith([
      { id: 'm1', name: 'Ada', labels: ['l1'] },
      { id: 'm2', name: 'Bo', labels: [] },
    ])
    await openPopover()
    await user.click(await screen.findByRole('checkbox', { name: 'Board' }))
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledTimes(1))
    expect(mocks.assign).toHaveBeenNthCalledWith(1, { add: ['l1'], memberIds: ['m1', 'm2'] })

    mocks.assign.mockResolvedValue({ matched: 2, labels: [{ id: 'l1', added: 0, removed: 1 }] })
    await act(() => mocks.toast.mock.calls[0][0].action.onClick())

    expect(mocks.assign).toHaveBeenNthCalledWith(2, { remove: ['l1'], memberIds: ['m2'] })
  })

  it('creates a label once when Enter is pressed twice', async () => {
    const user = userEvent.setup()
    mocks.createLabel.mockReturnValue(new Promise(() => undefined))
    renderPopover([{ id: 'm1', name: 'Ada', labels: [] }])
    await openPopover()

    await user.type(screen.getByRole('textbox', { name: 'Create a label' }), 'Urgent{Enter}{Enter}')

    expect(mocks.createLabel).toHaveBeenCalledTimes(1)
  })

  it('creates a label and adds it to the selected members with "Create and add"', async () => {
    const user = userEvent.setup()
    mocks.createLabel.mockResolvedValue(label('l9', 'Urgent', 0))
    mocks.assign.mockResolvedValue({ matched: 1, labels: [{ id: 'l9', added: 1, removed: 0 }] })
    renderPopover([{ id: 'm1', name: 'Ada', labels: [] }])
    await openPopover()

    await user.type(screen.getByRole('textbox', { name: 'Create a label' }), 'Urgent')
    await user.click(screen.getByRole('button', { name: 'Create and add' }))

    await waitFor(() => expect(mocks.toast).toHaveBeenCalledTimes(1))
    expect(mocks.createLabel).toHaveBeenCalledWith('Urgent')
    expect(mocks.assign).toHaveBeenCalledWith({ add: ['l9'], memberIds: ['m1'] })
  })

  it('names a label deleted elsewhere in the error toast, not the raw backend message', async () => {
    const user = userEvent.setup()
    mocks.assign.mockRejectedValue(
      new ApiError(
        { error: 'invalid data provided: unknown label', code: ErrorCode.InvalidData },
        new Response(null, { status: 400 })
      )
    )
    renderPopover([{ id: 'm1', name: 'Ada', labels: [] }])
    await openPopover()
    await user.click(await screen.findByRole('checkbox', { name: 'Board' }))

    await waitFor(() => expect(mocks.toast).toHaveBeenCalledTimes(1))
    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({ description: 'This label no longer exists. It may have been deleted elsewhere.' })
    )
  })

  it('sends the filter and undoes the members it added to when every matching member is selected', async () => {
    const user = userEvent.setup()
    mocks.summary = { matching: 5, labels: { l1: 3 } }
    mocks.readIds.mockResolvedValue({ ids: ['m4', 'm5'], complete: true })
    mocks.assign.mockResolvedValue({ matched: 5, labels: [{ id: 'l1', added: 2, removed: 0 }] })
    const selection: BulkSelection = { ...rowsSelection([]), allMatching: true, count: 5, matching: 5 }
    renderPopover([], selection)
    await openPopover()
    await user.click(await screen.findByRole('checkbox', { name: 'Board' }))

    await waitFor(() => expect(mocks.toast).toHaveBeenCalledTimes(1))
    expect(mocks.readIds).toHaveBeenCalledWith({ notLabels: ['l1'] })
    expect(mocks.assign).toHaveBeenCalledWith({ add: ['l1'], filter: {} })

    mocks.assign.mockResolvedValue({ matched: 5, labels: [{ id: 'l1', added: 0, removed: 2 }] })
    await act(() => mocks.toast.mock.calls[0][0].action.onClick())

    expect(mocks.assign).toHaveBeenLastCalledWith({ remove: ['l1'], memberIds: ['m4', 'm5'] })
  })

  describe('every matching member', () => {
    const allSelection = (matching: number): BulkSelection => ({
      ...rowsSelection([]),
      allMatching: true,
      count: matching,
      matching,
    })

    beforeEach(() => {
      mocks.labels = [label('l1', 'Board', 4), label('l2', 'Volunteers', 1), label('l3', 'Treasury', 0)]
    })

    it('shows no state, and changes nothing, until the server has counted the labels', async () => {
      const user = userEvent.setup()
      renderPopover([], allSelection(0))
      await openPopover()

      const board = screen.getByRole('checkbox', { name: 'Board' })
      expect(board).toBeDisabled()
      expect(board).not.toBeChecked()
      expect(screen.queryByText('None has it')).not.toBeInTheDocument()
      await user.click(board)
      expect(mocks.assign).not.toHaveBeenCalled()
    })

    it('reads all, some and none from the server counts against the matching total', async () => {
      mocks.summary = { matching: 4, labels: { l1: 4, l2: 1, l3: 0 } }
      renderPopover([], allSelection(4))
      await openPopover()

      expect(await screen.findByText('All have it')).toBeInTheDocument()
      expect(screen.getByRole('checkbox', { name: 'Board' })).toBeChecked()
      expect(screen.getByText('1 of 4 have it')).toBeInTheDocument()
      expect(screen.getByRole('checkbox', { name: 'Volunteers' })).toBeEnabled()
      expect(screen.getByText('None has it')).toBeInTheDocument()
    })

    it('reads the members without the label when adding, and undoes only those', async () => {
      const user = userEvent.setup()
      mocks.summary = { matching: 4, labels: { l1: 1, l2: 0, l3: 0 } }
      mocks.readIds.mockResolvedValue({ ids: ['m2', 'm3', 'm4'], complete: true })
      mocks.assign.mockResolvedValue({ matched: 4, labels: [{ id: 'l2', added: 3, removed: 0 }] })
      renderPopover([], { ...allSelection(4), filter: { groupId: 'c1' } })
      await openPopover()
      await user.click(await screen.findByRole('checkbox', { name: 'Volunteers' }))

      await waitFor(() => expect(mocks.toast).toHaveBeenCalledTimes(1))
      expect(mocks.readIds).toHaveBeenCalledWith({ groupId: 'c1', notLabels: ['l2'] })
      expect(mocks.assign).toHaveBeenCalledWith({ add: ['l2'], filter: { groupId: 'c1' } })
    })

    it('reads the members of the filter that the write takes, keeping its notLabels', async () => {
      const user = userEvent.setup()
      mocks.summary = { matching: 4, labels: { l1: 1, l2: 0, l3: 0 } }
      mocks.readIds.mockResolvedValue({ ids: ['m2', 'm3', 'm4'], complete: true })
      mocks.assign.mockResolvedValue({ matched: 4, labels: [{ id: 'l2', added: 3, removed: 0 }] })
      renderPopover([], { ...allSelection(4), filter: { notLabels: ['l3'] } })
      await openPopover()
      await user.click(await screen.findByRole('checkbox', { name: 'Volunteers' }))

      await waitFor(() => expect(mocks.toast).toHaveBeenCalledTimes(1))
      expect(mocks.readIds).toHaveBeenCalledWith({ notLabels: ['l3', 'l2'] })
      expect(mocks.assign).toHaveBeenCalledWith({ add: ['l2'], filter: { notLabels: ['l3'] } })
    })

    it('reads the members with the label when removing, and undoes only those', async () => {
      const user = userEvent.setup()
      mocks.summary = { matching: 2, labels: { l1: 2, l2: 0, l3: 0 } }
      mocks.readIds.mockResolvedValue({ ids: ['m1', 'm2'], complete: true })
      mocks.assign.mockResolvedValue({ matched: 2, labels: [{ id: 'l1', added: 0, removed: 2 }] })
      renderPopover([], { ...allSelection(2), filter: { labels: ['l2'] } })
      await openPopover()
      await user.click(await screen.findByRole('checkbox', { name: 'Board' }))

      await waitFor(() => expect(mocks.toast).toHaveBeenCalledTimes(1))
      expect(mocks.readIds).toHaveBeenCalledWith({ labels: ['l2', 'l1'] })
      expect(mocks.assign).toHaveBeenCalledWith({ remove: ['l1'], filter: { labels: ['l2'] } })
    })

    it('offers no undo when the members read differ from the ones the server changed', async () => {
      const user = userEvent.setup()
      mocks.summary = { matching: 4, labels: { l1: 1, l2: 0, l3: 0 } }
      mocks.readIds.mockResolvedValue({ ids: ['m2', 'm3', 'm4'], complete: true })
      mocks.assign.mockResolvedValue({ matched: 4, labels: [{ id: 'l2', added: 2, removed: 0 }] })
      renderPopover([], allSelection(4))
      await openPopover()
      await user.click(await screen.findByRole('checkbox', { name: 'Volunteers' }))

      await waitFor(() => expect(mocks.toast).toHaveBeenCalledTimes(1))
      expect(mocks.assign).toHaveBeenCalledWith({ add: ['l2'], filter: {} })
      expect(mocks.toast.mock.calls[0][0].action).toBeUndefined()
    })

    it('changes the filter without an undo when the members are too many to read whole', async () => {
      const user = userEvent.setup()
      mocks.summary = { matching: 4, labels: { l1: 1, l2: 0, l3: 0 } }
      mocks.readIds.mockResolvedValue({ ids: ['m2'], complete: false })
      mocks.assign.mockResolvedValue({ matched: 4, labels: [{ id: 'l2', added: 3, removed: 0 }] })
      renderPopover([], allSelection(4))
      await openPopover()
      await user.click(await screen.findByRole('checkbox', { name: 'Volunteers' }))

      await waitFor(() => expect(mocks.toast).toHaveBeenCalledTimes(1))
      expect(mocks.assign).toHaveBeenCalledWith({ add: ['l2'], filter: {} })
      expect(mocks.toast.mock.calls[0][0].action).toBeUndefined()
    })

    it('sends nothing more while the members of a change are read', async () => {
      const user = userEvent.setup()
      mocks.summary = { matching: 4, labels: { l1: 1, l2: 0, l3: 0 } }
      mocks.readIds.mockReturnValue(new Promise(() => undefined))
      renderPopover([], allSelection(4))
      await openPopover()
      const volunteers = await screen.findByRole('checkbox', { name: 'Volunteers' })
      await user.click(volunteers)
      await user.click(volunteers)

      expect(volunteers).toBeDisabled()
      expect(mocks.readIds).toHaveBeenCalledTimes(1)
      expect(mocks.assign).not.toHaveBeenCalled()
    })

    it('writes straight away, without an undo, when the change flips more members than the read can hold', async () => {
      const user = userEvent.setup()
      mocks.summary = { matching: 6000, labels: { l1: 0, l2: 0, l3: 0 } }
      mocks.assign.mockResolvedValue({ matched: 6000, labels: [{ id: 'l2', added: 6000, removed: 0 }] })
      renderPopover([], allSelection(6000))
      await openPopover()
      await user.click(await screen.findByRole('checkbox', { name: 'Volunteers' }))

      await waitFor(() => expect(mocks.toast).toHaveBeenCalledTimes(1))
      expect(mocks.readIds).not.toHaveBeenCalled()
      expect(mocks.assign).toHaveBeenCalledWith({ add: ['l2'], filter: {} })
      expect(mocks.toast.mock.calls[0][0].action).toBeUndefined()
    })

    it('still changes the members, without an undo, when their ids cannot be read', async () => {
      const user = userEvent.setup()
      mocks.summary = { matching: 4, labels: { l1: 1, l2: 0, l3: 0 } }
      mocks.readIds.mockRejectedValue(new Error('network down'))
      mocks.assign.mockResolvedValue({ matched: 4, labels: [{ id: 'l2', added: 3, removed: 0 }] })
      renderPopover([], allSelection(4))
      await openPopover()
      await user.click(await screen.findByRole('checkbox', { name: 'Volunteers' }))

      await waitFor(() => expect(mocks.toast).toHaveBeenCalledTimes(1))
      expect(mocks.assign).toHaveBeenCalledWith({ add: ['l2'], filter: {} })
      expect(mocks.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: expect.stringContaining('You added "Volunteers" to 3 members'),
          type: 'success',
        })
      )
      expect(mocks.toast.mock.calls[0][0].action).toBeUndefined()
    })

    it('keeps the counts out of session replays', async () => {
      mocks.summary = { matching: 4, labels: { l1: 4, l2: 1, l3: 0 } }
      renderPopover([], allSelection(4))
      await openPopover()

      expect(screen.getByText('All have it').closest('.ph-no-capture')).not.toBeNull()
    })
  })
})
