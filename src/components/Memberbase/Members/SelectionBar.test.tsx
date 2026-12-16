import userEvent from '@testing-library/user-event'
import { ApiErrorCode } from '@vocdoni/api-client'
import { ApiError, ErrorCode } from '~components/Auth/api'
import { render, screen } from '~src/test-utils'
import type { Group } from '~src/queries/groups'
import { MemberBulkActions } from './SelectionBar'

const mocks = vi.hoisted(() => ({
  censuses: [] as Group[],
  censusId: null as string | null,
  update: vi.fn(),
  resetSelectedRows: vi.fn(),
  toast: vi.fn(),
}))

vi.mock('~src/queries/groups', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/groups')>()
  return {
    ...actual,
    useAllGroups: () => ({ data: { censuses: mocks.censuses, autoGroup: undefined } }),
    useUpdateGroup: () => ({ mutate: mocks.update, isPending: false }),
  }
})

vi.mock('./membersNavigation', () => ({
  useCensusParam: () => ({ censusId: mocks.censusId, setCensus: vi.fn() }),
}))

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
// A dropdown, as on a wide screen; the bottom sheet is ResponsiveMenu's own test.
vi.mock('~components/ui/useIsMobile', () => ({ useIsMobile: () => false }))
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

const growth = {
  processId: '6650f0c0c0c0c0c0c0c0c0c0',
  lines: [],
  totalCents: 31000,
  paidCents: 29000,
  dueCents: 2000,
  censusSize: 700,
  currency: 'eur',
}

const renderBar = () => {
  const onNewCensus = vi.fn()
  render(<MemberBulkActions onDelete={vi.fn()} onNewCensus={onNewCensus} />)
  return { onNewCensus }
}

const openMenu = async () => {
  await userEvent.click(screen.getByRole('button', { name: 'Add to a census' }))
}

describe('MemberBulkActions: add to a census', () => {
  beforeEach(() => {
    mocks.censuses = [census('c1', 'Board', 3), census('c2', 'Assembly', 0)]
    mocks.censusId = null
    mocks.update.mockReset()
    mocks.resetSelectedRows.mockReset()
    mocks.toast.mockReset()
  })

  it('lists each census with its count, then a new census item', async () => {
    renderBar()
    await openMenu()

    expect(await screen.findByRole('menuitem', { name: 'Board · 3' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Assembly · 0' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'New census…' })).toBeInTheDocument()
  })

  it('adds the selected members to the census picked', async () => {
    renderBar()
    await openMenu()
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Board · 3' }))

    expect(mocks.update).toHaveBeenCalledTimes(1)
    expect(mocks.update).toHaveBeenCalledWith({ groupId: 'c1', body: { addMembers: ['m1', 'm2'] } }, expect.any(Object))
  })

  it('explains a refused growth payment and clears nothing', async () => {
    mocks.update.mockImplementation((_variables, options) =>
      options.onError(
        new ApiError(
          { error: 'raw', code: ApiErrorCode.PaymentRequired, data: growth },
          new Response(null, { status: 402 })
        )
      )
    )
    renderBar()
    await openMenu()
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Board · 3' }))

    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Could not add the members',
        description: expect.stringContaining('beyond what was paid for'),
        type: 'error',
      })
    )
    expect(mocks.resetSelectedRows).not.toHaveBeenCalled()
  })

  it('opens the new census dialog from the menu', async () => {
    const { onNewCensus } = renderBar()
    await openMenu()
    await userEvent.click(await screen.findByRole('menuitem', { name: 'New census…' }))

    expect(onNewCensus).toHaveBeenCalledTimes(1)
    expect(mocks.update).not.toHaveBeenCalled()
  })
})

describe('MemberBulkActions: remove from a census', () => {
  beforeEach(() => {
    mocks.censuses = [census('c1', 'Board', 3)]
    mocks.censusId = 'c1'
    mocks.update.mockReset()
    mocks.resetSelectedRows.mockReset()
    mocks.toast.mockReset()
  })

  it('offers only removal in a census, with no add menu or delete', () => {
    renderBar()

    expect(screen.getByRole('button', { name: 'Remove from census' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add to a census' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
  })

  it('removes the selected members from the census, with no confirmation', async () => {
    renderBar()
    await userEvent.click(screen.getByRole('button', { name: 'Remove from census' }))

    expect(mocks.update).toHaveBeenCalledTimes(1)
    expect(mocks.update).toHaveBeenCalledWith(
      { groupId: 'c1', body: { removeMembers: ['m1', 'm2'] } },
      expect.any(Object)
    )
  })

  it('sends one removal when the button is clicked twice before it settles', async () => {
    mocks.update.mockImplementation(() => undefined)
    renderBar()
    const remove = screen.getByRole('button', { name: 'Remove from census' })
    await userEvent.click(remove)
    await userEvent.click(remove)

    expect(mocks.update).toHaveBeenCalledTimes(1)
  })

  it('says a member with a ballot in a vote in progress cannot leave, and keeps the selection', async () => {
    mocks.update.mockImplementation((_variables, options) =>
      options.onError(
        new ApiError(
          { error: 'raw', code: ErrorCode.CensusMemberAlreadySignedFor },
          new Response(null, { status: 400 })
        )
      )
    )
    renderBar()
    await userEvent.click(screen.getByRole('button', { name: 'Remove from census' }))

    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Could not remove the members',
        description: expect.stringContaining('ballot in a vote in progress'),
        type: 'error',
      })
    )
    expect(mocks.resetSelectedRows).not.toHaveBeenCalled()
  })

  it('clears the selection and says how many left once removed', async () => {
    mocks.update.mockImplementation((_variables, options) => options.onSuccess())
    renderBar()
    await userEvent.click(screen.getByRole('button', { name: 'Remove from census' }))

    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: '2 members removed from "Board".', type: 'success' })
    )
    expect(mocks.resetSelectedRows).toHaveBeenCalledTimes(1)
  })
})
