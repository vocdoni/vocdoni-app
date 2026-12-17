import userEvent from '@testing-library/user-event'
import { ApiErrorCode } from '@vocdoni/api-client'
import { ApiError } from '~components/Auth/api'
import { render, screen, waitFor, within } from '~src/test-utils'
import type { Group } from '~src/queries/groups'
import { AddMembersToCensusDialog } from './AddMembersToCensusDialog'

const mocks = vi.hoisted(() => ({
  census: undefined as (Group & { memberIds?: string[] }) | undefined,
  members: [] as { id: string; name: string; surname: string; email: string; memberNumber: string }[],
  total: 0,
  error: null as Error | null,
  lastSearch: '',
  update: vi.fn(),
  resetSelectedRows: vi.fn(),
  toast: vi.fn(),
}))

vi.mock('~src/queries/groups', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/groups')>()
  return {
    ...actual,
    useGroup: () => ({ data: mocks.census }),
    useUpdateGroup: () => ({ mutate: mocks.update, isPending: false }),
  }
})

vi.mock('~src/queries/members', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/members')>()
  return {
    ...actual,
    useMembersSearch: (search: string) => {
      mocks.lastSearch = search
      return {
        data: { members: mocks.members, pagination: { totalItems: mocks.total } },
        isLoading: false,
        error: mocks.error,
      }
    },
  }
})

vi.mock('./membersNavigation', () => ({
  useCensusParam: () => ({ censusId: 'c1', setCensus: vi.fn() }),
}))

vi.mock('../TableProvider', () => ({
  useTable: () => ({ resetSelectedRows: mocks.resetSelectedRows }),
}))

vi.mock('~components/Toast', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~components/Toast')>()),
  useToast: () => mocks.toast,
}))
vi.mock('~components/Pricing/useBuyRoomAction', () => ({ useBuyRoomAction: () => () => undefined }))

const member = (id: string, name: string, surname: string) => ({
  id,
  name,
  surname,
  email: `${name.toLowerCase()}@example.test`,
  memberNumber: id,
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

const renderDialog = () => {
  const onClose = vi.fn()
  render(<AddMembersToCensusDialog onClose={onClose} />)
  return { onClose }
}

describe('AddMembersToCensusDialog', () => {
  beforeEach(() => {
    mocks.census = {
      id: 'c1',
      title: 'Board',
      description: '',
      createdAt: '',
      updatedAt: '',
      censusIds: [],
      membersCount: 1,
      memberIds: ['1'],
    }
    mocks.members = [member('1', 'Ada', 'Lovelace'), member('2', 'Alan', 'Turing')]
    mocks.total = 2
    mocks.lastSearch = ''
    mocks.error = null
    mocks.update.mockReset()
    mocks.resetSelectedRows.mockReset()
    mocks.toast.mockReset()
  })

  it('locks the members already in the census as checked, and leaves the rest pickable', () => {
    renderDialog()

    const ada = screen.getByRole('checkbox', { name: 'Ada Lovelace, Already in this census' })
    expect(ada).toBeChecked()
    expect(ada).toBeDisabled()
    expect(screen.getByRole('checkbox', { name: 'Alan Turing' })).not.toBeChecked()
    expect(screen.getByText('Already in this census')).toBeInTheDocument()
  })

  it('searches the members after a short pause', async () => {
    const user = userEvent.setup()
    renderDialog()

    await user.type(screen.getByRole('textbox', { name: 'Search members' }), 'Tur')

    await waitFor(() => expect(mocks.lastSearch).toBe('Tur'))
  })

  it('says when a search finds no member, and that more exist beyond the first rows', async () => {
    const user = userEvent.setup()
    mocks.members = []
    mocks.total = 0
    renderDialog()

    await user.type(screen.getByRole('textbox', { name: 'Search members' }), 'zzz')

    expect(await screen.findByText('No member matches "zzz".')).toBeInTheDocument()
  })

  it('shows a load error inside the list, not as a no-match', async () => {
    const user = userEvent.setup()
    mocks.members = []
    mocks.total = 0
    mocks.error = new Error('boom')
    renderDialog()

    await user.type(screen.getByRole('textbox', { name: 'Search members' }), 'zzz')

    expect(within(screen.getByRole('table')).getByText('Unable to load members')).toBeInTheDocument()
    expect(screen.queryByText('No member matches "zzz".')).not.toBeInTheDocument()
  })

  it('keeps the member rows and the echoed search out of replays', async () => {
    const user = userEvent.setup()
    renderDialog()

    expect(screen.getByRole('cell', { name: 'Alan' }).closest('.ph-no-capture')).not.toBeNull()
    expect(screen.getByRole('checkbox', { name: 'Alan Turing' }).closest('.ph-no-capture')).not.toBeNull()

    mocks.members = []
    mocks.total = 0
    await user.type(screen.getByRole('textbox', { name: 'Search members' }), 'zzz')

    expect(await screen.findByText('No member matches "zzz".')).toHaveClass('ph-no-capture')
  })

  it('marks a ticked row and says so when the member has no email', async () => {
    const user = userEvent.setup()
    mocks.members = [member('1', 'Ada', 'Lovelace'), { ...member('2', 'Alan', 'Turing'), email: '' }]
    renderDialog()

    expect(screen.getByText('No email')).toBeInTheDocument()
    const row = screen.getByRole('checkbox', { name: 'Alan Turing' }).closest('tr')
    expect(row).not.toHaveAttribute('aria-selected')
    expect(
      screen.getByRole('checkbox', { name: 'Ada Lovelace, Already in this census' }).closest('tr')
    ).not.toHaveAttribute('aria-selected')

    await user.click(screen.getByRole('checkbox', { name: 'Alan Turing' }))

    expect(row).toHaveAttribute('aria-selected', 'true')
  })

  it('does not say all are in the census when the search has more matches than the rows listed', () => {
    mocks.members = [member('1', 'Ada', 'Lovelace')]
    mocks.total = 250
    renderDialog()

    expect(screen.queryByText('All members are already in this census.')).not.toBeInTheDocument()
  })

  it('says when every member shown is already in the census', () => {
    mocks.members = [member('1', 'Ada', 'Lovelace')]
    mocks.total = 1
    renderDialog()

    expect(screen.getByText('All members are already in this census.')).toBeInTheDocument()
  })

  it('shows how many members the search has beyond the rows listed', () => {
    mocks.total = 250
    renderDialog()

    expect(screen.getByText('Showing the first 100 of 250. Search a name to find more.')).toBeInTheDocument()
  })

  it('adds only the picked members, then clears the selection and closes', async () => {
    const user = userEvent.setup()
    mocks.update.mockImplementation((_variables, options) => options.onSuccess())
    const { onClose } = renderDialog()

    await user.click(screen.getByRole('checkbox', { name: 'Alan Turing' }))
    await user.click(screen.getByRole('button', { name: 'Add 1 member' }))

    expect(mocks.update).toHaveBeenCalledTimes(1)
    expect(mocks.update).toHaveBeenCalledWith({ groupId: 'c1', body: { addMembers: ['2'] } }, expect.any(Object))
    expect(mocks.resetSelectedRows).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('keeps the submit disabled until a member is picked', async () => {
    const user = userEvent.setup()
    renderDialog()

    const submit = screen.getByRole('button', { name: 'Add members' })
    expect(submit).toBeDisabled()
    await user.click(screen.getByRole('checkbox', { name: 'Alan Turing' }))

    expect(screen.getByRole('button', { name: 'Add 1 member' })).toBeEnabled()
  })

  it('titles the dialog generically and keeps submit off until the census has loaded', () => {
    mocks.census = undefined
    renderDialog()

    expect(screen.getByRole('heading', { name: 'Add members' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add members' })).toBeDisabled()
  })

  it('sends one write when submit is clicked twice before the write settles', async () => {
    const user = userEvent.setup()
    mocks.update.mockImplementation(() => undefined)
    renderDialog()

    await user.click(screen.getByRole('checkbox', { name: 'Alan Turing' }))
    const submit = screen.getByRole('button', { name: 'Add 1 member' })
    await user.click(submit)
    await user.click(submit)

    expect(mocks.update).toHaveBeenCalledTimes(1)
  })

  it('explains a refused growth payment, and keeps the dialog open', async () => {
    const user = userEvent.setup()
    mocks.update.mockImplementation((_variables, options) =>
      options.onError(
        new ApiError(
          { error: 'raw', code: ApiErrorCode.PaymentRequired, data: growth },
          new Response(null, { status: 402 })
        )
      )
    )
    const { onClose } = renderDialog()

    await user.click(screen.getByRole('checkbox', { name: 'Alan Turing' }))
    await user.click(screen.getByRole('button', { name: 'Add 1 member' }))

    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Could not add the members',
        description: expect.stringContaining('beyond what was paid for'),
        type: 'error',
      })
    )
    expect(onClose).not.toHaveBeenCalled()
    expect(within(screen.getByRole('dialog')).getByRole('checkbox', { name: 'Alan Turing' })).toBeChecked()
  })
})
