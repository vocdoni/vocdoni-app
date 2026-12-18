import userEvent from '@testing-library/user-event'
import { ApiErrorCode } from '@vocdoni/api-client'
import { ApiError, ErrorCode } from '~components/Auth/api'
import { render, screen, waitFor, within } from '~src/test-utils'
import type { Group } from '~src/queries/groups'
import { MemberBulkActions } from './SelectionBar'
import { type BulkSelection } from './useBulkSelection'

const mocks = vi.hoisted(() => ({
  censuses: [] as Group[],
  censusId: null as string | null,
  update: vi.fn(),
  resetSelectedRows: vi.fn(),
  goToFirstPage: vi.fn(),
  selectAll: vi.fn(),
  leftAllMatching: false,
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

const votesMock = vi.hoisted(() => ({ value: { rows: [], complete: false } as unknown }))
vi.mock('~src/queries/votes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~src/queries/votes')>()),
  useCensusVotes: () => votesMock.value,
}))

vi.mock('./membersNavigation', () => ({
  useCensusParam: () => ({ censusId: mocks.censusId, setCensus: vi.fn() }),
  useGoToFirstPage: () => mocks.goToFirstPage,
}))

vi.mock('../TableProvider', () => ({
  useTable: () => ({
    selectedRows: [{ id: 'm1' }, { id: 'm2' }],
    resetSelectedRows: mocks.resetSelectedRows,
    selectAllMatching: mocks.selectAll,
    leftAllMatching: mocks.leftAllMatching,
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

const renderBar = (selection: BulkSelection = rowsSelection) => {
  const onNewCensus = vi.fn()
  render(<MemberBulkActions selection={selection} onDelete={vi.fn()} onNewCensus={onNewCensus} />)
  return { onNewCensus }
}

const openMenu = async () => {
  await userEvent.click(screen.getByRole('button', { name: 'Add to a census' }))
}

describe('MemberBulkActions: add to a census', () => {
  beforeEach(() => {
    mocks.censuses = [census('c1', 'Board', 3), census('c2', 'Assembly', 0)]
    mocks.censusId = null
    mocks.leftAllMatching = false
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

    // The menu hands its pick over after it has closed
    await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(1))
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

    await waitFor(() =>
      expect(mocks.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Could not add the members',
          description: expect.stringContaining('beyond what was paid for'),
          type: 'error',
        })
      )
    )
    expect(mocks.resetSelectedRows).not.toHaveBeenCalled()
  })

  it('opens the new census dialog from the menu', async () => {
    const { onNewCensus } = renderBar()
    await openMenu()
    await userEvent.click(await screen.findByRole('menuitem', { name: 'New census…' }))

    await waitFor(() => expect(onNewCensus).toHaveBeenCalledTimes(1))
    expect(mocks.update).not.toHaveBeenCalled()
  })
})

describe('MemberBulkActions: remove from a census', () => {
  beforeEach(() => {
    mocks.censuses = [census('c1', 'Board', 3)]
    mocks.censusId = 'c1'
    mocks.update.mockReset()
    mocks.resetSelectedRows.mockReset()
    mocks.goToFirstPage.mockReset()
    mocks.toast.mockReset()
    votesMock.value = { rows: [], complete: false }
  })

  const askToRemove = async () => {
    await userEvent.click(screen.getByRole('button', { name: 'Remove from census' }))
    return screen.getByRole('dialog')
  }

  it('offers only removal in a census, with no add menu or delete', () => {
    renderBar()

    expect(screen.getByRole('button', { name: 'Remove from census' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add to a census' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
  })

  it('asks before removing, without the vote warning when no vote uses the census', async () => {
    renderBar()
    const dialog = await askToRemove()

    expect(within(dialog).getByText('Remove from "Board"?')).toBeInTheDocument()
    expect(within(dialog).queryByText(/Votes use this census/)).not.toBeInTheDocument()
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('warns that votes use the census and removes the selected members once confirmed', async () => {
    mocks.censuses = [{ ...census('c1', 'Board', 3), censusIds: ['p1'] }]
    renderBar()
    const dialog = await askToRemove()

    expect(
      within(dialog).getByText(/Votes use this census: these members will no longer be able to vote/)
    ).toBeInTheDocument()
    expect(mocks.update).not.toHaveBeenCalled()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove members' }))

    expect(mocks.update).toHaveBeenCalledTimes(1)
    expect(mocks.update).toHaveBeenCalledWith(
      { groupId: 'c1', body: { removeMembers: ['m1', 'm2'] } },
      expect.any(Object)
    )
  })

  it('sends nothing when the removal is cancelled', async () => {
    renderBar()
    const dialog = await askToRemove()
    await userEvent.click(within(dialog).getByRole('button', { name: 'No, go back' }))

    expect(mocks.update).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('sends one removal when confirm is clicked twice before it settles', async () => {
    mocks.update.mockImplementation(() => undefined)
    renderBar()
    const dialog = await askToRemove()
    const confirm = within(dialog).getByRole('button', { name: 'Remove members' })
    await userEvent.click(confirm)
    await userEvent.click(confirm)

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
    const dialog = await askToRemove()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove members' }))

    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Could not remove the members',
        description: expect.stringContaining('ballot in a vote in progress'),
        type: 'error',
      })
    )
    expect(mocks.resetSelectedRows).not.toHaveBeenCalled()
    expect(mocks.goToFirstPage).not.toHaveBeenCalled()
  })

  it('names only the votes still running in the removal warning', async () => {
    mocks.censuses = [{ ...census('c1', 'Board', 3), censusIds: ['p1'] }]
    votesMock.value = {
      complete: true,
      rows: [
        { process: { id: 'v1', title: 'Assemblea', published: true, questions: [] }, state: 'live' },
        { process: { id: 'v2', title: 'Acabada', published: true, questions: [] }, state: 'closed' },
      ],
    }
    renderBar()
    const dialog = await askToRemove()

    expect(
      within(dialog).getByText(
        /Votes that have not ended use this census: these members will no longer be able to vote in them: "Assemblea"\./
      )
    ).toBeInTheDocument()
    expect(within(dialog).queryByText(/Acabada/)).not.toBeInTheDocument()
  })

  it('warns about no vote once every vote that uses the census is over', async () => {
    mocks.censuses = [{ ...census('c1', 'Board', 3), censusIds: ['p1'] }]
    votesMock.value = {
      complete: true,
      rows: [{ process: { id: 'v1', title: 'Acabada', published: true, questions: [] }, state: 'closed' }],
    }
    renderBar()
    const dialog = await askToRemove()

    expect(within(dialog).queryByText(/Votes/)).not.toBeInTheDocument()
  })

  it('clears the selection, goes to page 1 and says how many left once removed', async () => {
    mocks.update.mockImplementation((_variables, options) => options.onSuccess())
    renderBar()
    const dialog = await askToRemove()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove members' }))

    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: '2 members removed from "Board".', type: 'success' })
    )
    expect(mocks.resetSelectedRows).toHaveBeenCalledTimes(1)
    expect(mocks.goToFirstPage).toHaveBeenCalledTimes(1)
    expect(mocks.resetSelectedRows.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.goToFirstPage.mock.invocationCallOrder[0]
    )
  })
})

describe('MemberBulkActions: every matching member', () => {
  beforeEach(() => {
    mocks.censuses = [census('c1', 'Board', 3)]
    mocks.censusId = null
    mocks.selectAll.mockReset()
  })

  it('offers to select all members once the page is all selected', async () => {
    renderBar({ ...rowsSelection, canSelectAll: true, matching: 30 })
    await userEvent.click(screen.getByRole('button', { name: 'Select all 30 members' }))

    expect(mocks.selectAll).toHaveBeenCalledTimes(1)
  })

  it('names the import in the select-all offer of a tracked import', () => {
    renderBar({ ...rowsSelection, canSelectAll: true, matching: 30, unfiltered: false, filter: { importId: 'i1' } })

    expect(screen.getByRole('button', { name: 'Select all 30 that match' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Select all 30 members' })).not.toBeInTheDocument()
  })

  it('says every matching member is selected, with no offer left to make', () => {
    renderBar({
      ...rowsSelection,
      allMatching: true,
      count: 4,
      matching: 4,
      unfiltered: false,
      filter: { search: 'a' },
    })

    expect(screen.getByText('All 4 are selected.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Select all/ })).not.toBeInTheDocument()
  })

  it('holds back the census choices until every matching member is resolved', async () => {
    renderBar({ ...rowsSelection, allMatching: true, complete: false, ids: [] })
    await openMenu()

    expect(await screen.findByRole('menuitem', { name: 'Board · 3' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('menuitem', { name: 'New census…' })).toBeEnabled()
  })

  it('reads the ids of an unfiltered selection only when the census menu is opened', async () => {
    const requestIds = vi.fn()
    renderBar({ ...rowsSelection, allMatching: true, complete: false, requestIds })
    await openMenu()

    expect(requestIds).toHaveBeenCalledTimes(1)
  })

  it('keeps delete open over the cap without a filter, and names only the census in the notice', () => {
    renderBar({ ...rowsSelection, allMatching: true, complete: false, ids: [], matching: 5000, tooMany: true })

    expect(
      screen.getByText('Too many members to add to a census. Narrow the list to fewer members.')
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add to a census' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Delete' })).toBeEnabled()
  })

  it('names the census and delete in the notice when the filter is over the cap', () => {
    renderBar({
      ...rowsSelection,
      allMatching: true,
      complete: false,
      ids: [],
      matching: 5000,
      tooMany: true,
      unfiltered: false,
      filter: { search: 'a' },
    })

    expect(
      screen.getByText('Too many members to add to a census or delete at once. Narrow the list to fewer members.')
    ).toBeInTheDocument()
  })

  it('lists the census menu, then labels, then delete', () => {
    renderBar()

    const census = screen.getByRole('button', { name: 'Add to a census' })
    const labels = screen.getByRole('button', { name: 'Labels' })
    const remove = screen.getByRole('button', { name: 'Delete' })
    expect(census.compareDocumentPosition(labels) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(labels.compareDocumentPosition(remove) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it.each(['{Enter}', ' ', '{ArrowDown}'])(
    'reads the ids when the census menu is opened with the key %j',
    async (key) => {
      const requestIds = vi.fn()
      renderBar({ ...rowsSelection, allMatching: true, complete: false, requestIds })
      screen.getByRole('button', { name: 'Add to a census' }).focus()
      await userEvent.keyboard(key)

      expect(await screen.findByRole('menuitem', { name: 'Board · 3' })).toBeInTheDocument()
      expect(requestIds).toHaveBeenCalledTimes(1)
    }
  )

  it('says only the members on the page are selected once a row left "all N" mode', () => {
    mocks.leftAllMatching = true
    renderBar(rowsSelection)
    expect(screen.getByText('Only the members on this page are selected now.')).toBeInTheDocument()
  })
})
