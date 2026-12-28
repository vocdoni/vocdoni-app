import userEvent from '@testing-library/user-event'
import { ApiError, ErrorCode } from '~components/Auth/api'
import { render, screen, waitFor } from '~src/test-utils'
import { DeleteMemberModal, DeleteModes } from './DeleteMembersDialog'
import { type BulkSelection } from './useBulkSelection'

const mocks = vi.hoisted(() => ({
  del: vi.fn(),
  toast: vi.fn(),
}))

vi.mock('~src/queries/members', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/members')>()
  return {
    ...actual,
    useDeleteMembers: () => ({ mutateAsync: mocks.del, isPending: false }),
    useMembersCount: () => ({ total: 12, isFetching: false }),
    useInvalidateMembers: () => () => Promise.resolve([]),
  }
})

vi.mock('../TableProvider', () => ({
  useTable: () => ({ selectedRows: [], resetSelectedRows: vi.fn(), toggleOne: vi.fn() }),
}))

vi.mock('~components/Pricing/useBuyRoomAction', () => ({ useBuyRoomAction: () => () => undefined }))

vi.mock('./membersNavigation', () => ({ useGoToFirstPage: () => vi.fn() }))

vi.mock('~components/Toast', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~components/Toast')>()),
  useToast: () => mocks.toast,
}))

const selection = (overrides: Partial<BulkSelection>): BulkSelection => ({
  count: 2,
  matching: 2,
  allMatching: true,
  filter: {},
  unfiltered: false,
  ids: ['a', 'b'],
  complete: true,
  resolving: false,
  failed: false,
  retry: () => undefined,
  requestIds: () => undefined,
  tooMany: false,
  canSelectAll: false,
  ...overrides,
})

const renderDelete = (mode: DeleteModes, bulk: BulkSelection) =>
  render(<DeleteMemberModal isOpen onClose={vi.fn()} mode={mode} selection={bulk} />)

describe('DeleteMemberModal with every matching member', () => {
  beforeEach(() => {
    mocks.del.mockReset().mockResolvedValue(undefined)
    mocks.toast.mockReset()
  })

  it('deletes the whole list with `all` when no filter narrows it', async () => {
    const user = userEvent.setup()
    renderDelete(DeleteModes.ALL, selection({ unfiltered: true, ids: [], complete: false }))
    await user.click(screen.getByRole('button', { name: 'Delete 12 members' }))

    await waitFor(() => expect(mocks.del).toHaveBeenCalledTimes(1))
    expect(mocks.del).toHaveBeenCalledWith({ all: true })
  })

  it('deletes the members the search or filter resolved, by their ids', async () => {
    const user = userEvent.setup()
    renderDelete(DeleteModes.SELECTED, selection({ filter: { search: 'ada' } }))
    await user.click(screen.getByRole('button', { name: 'Delete 2 members' }))

    await waitFor(() => expect(mocks.del).toHaveBeenCalledTimes(1))
    expect(mocks.del).toHaveBeenCalledWith({ ids: ['a', 'b'] })
  })

  it('says why in the app’s own words when a member already has their ballot in a vote in progress', async () => {
    mocks.del.mockRejectedValue(
      new ApiError(
        { error: 'raw backend text', code: ErrorCode.CensusMemberAlreadySignedFor },
        new Response(null, { status: 409 })
      )
    )
    const user = userEvent.setup()
    renderDelete(DeleteModes.SELECTED, selection({}))
    await user.click(screen.getByRole('button', { name: 'Delete 2 members' }))

    await waitFor(() =>
      expect(mocks.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'error',
          title: 'Error deleting members',
          description: expect.stringMatching(/^Some of these members already have their ballot in a vote in progress/),
        })
      )
    )
  })

  it('keeps the confirm disabled, and says why, while the ids are not complete', () => {
    renderDelete(
      DeleteModes.SELECTED,
      selection({ filter: { search: 'ada' }, complete: false, resolving: true, ids: [] })
    )

    expect(screen.getByRole('button', { name: 'Delete 2 members' })).toBeDisabled()
    expect(screen.getByText('Getting the members ready…')).toBeInTheDocument()
  })

  it('keeps the confirm disabled when there are too many members to read', () => {
    renderDelete(
      DeleteModes.SELECTED,
      selection({ filter: { search: 'ada' }, complete: false, tooMany: true, ids: [] })
    )

    expect(screen.getByRole('button', { name: 'Delete 2 members' })).toBeDisabled()
    expect(
      screen.getByText('Too many members to add to a census or delete at once. Narrow the list to fewer members.')
    ).toBeInTheDocument()
  })
})
