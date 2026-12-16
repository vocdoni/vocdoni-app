import userEvent from '@testing-library/user-event'
import { ApiErrorCode } from '@vocdoni/api-client'
import { ApiError } from '~components/Auth/api'
import { render, screen } from '~src/test-utils'
import type { Group } from '~src/queries/groups'
import { MemberBulkActions } from './SelectionBar'

const mocks = vi.hoisted(() => ({
  censuses: [] as Group[],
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
