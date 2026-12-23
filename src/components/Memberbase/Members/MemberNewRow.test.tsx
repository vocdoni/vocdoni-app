import '@testing-library/jest-dom'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiErrorCode, hashMemberPassword } from '@vocdoni/api-client'
import { StrictMode } from 'react'
import { ApiError } from '~components/Auth/api'
import { render } from '~src/test-utils'
import { setReactProvidersMock } from '~src/test-utils-react-providers-mock'
import { MemberNewForm } from './MemberNewRow'
import { clearMemberDraft, markMemberDraftBought, saveMemberDraft, takeMemberDraft } from './memberDraft'

const addMutate = vi.hoisted(() => vi.fn())
const buyRoomAction = vi.hoisted(() => vi.fn())
const invalidateMembers = vi.hoisted(() => vi.fn(() => Promise.resolve([])))

// The toast action needs the router and the signed-in account, which this test does not set up
vi.mock('~components/Pricing/useBuyRoomAction', () => ({
  useBuyRoomAction: () => buyRoomAction,
}))

// Passes through to the real hashing, but can hold it open to test a submit during it
vi.mock('@vocdoni/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vocdoni/api-client')>()
  return { ...actual, hashMemberPassword: vi.fn(actual.hashMemberPassword) }
})

vi.mock('~src/queries/members', () => ({
  useAddMembers: () => ({ mutate: addMutate, isPending: false }),
  useEditMember: () => ({ mutate: vi.fn(), isPending: false }),
  useInvalidateMembers: () => invalidateMembers,
  useRefetchMemberList: () => () => Promise.resolve([]),
}))

// The label pills, the next free number and the duplicates of the new member's form
const checksState = vi.hoisted(() => ({
  labels: [] as { id: string; name: string }[],
  nextNumber: undefined as string | undefined,
  // What a lookup finds, by the field it matched on
  duplicates: [] as { member: { id: string; name: string; surname: string }; matchedBy: string[] }[],
  // Holds the lookup open until it resolves, to test a save while the save's own number check runs
  lookupGate: undefined as Promise<void> | undefined,
  // The member numbers a lookup was sent for, in order
  numberLookups: [] as string[],
}))
vi.mock('~src/queries/labels', () => ({
  useLabels: () => ({ data: { labels: checksState.labels, max: 10 } }),
}))
// A duplicate counts only for a field that was looked up, as the API matches on the values sent
const duplicatesFor = (lookup: Record<string, string | undefined>) =>
  checksState.duplicates.filter((item) => item.matchedBy.some((field) => !!lookup[field]))
vi.mock('~src/queries/member-imports', () => ({
  useNextMemberNumber: () => ({ data: checksState.nextNumber ? { memberNumber: checksState.nextNumber } : undefined }),
  useMemberDuplicates: (lookup: Record<string, string | undefined>, enabled: boolean) => ({
    data: enabled ? { duplicates: duplicatesFor(lookup) } : undefined,
  }),
  useFetchMemberDuplicates: () => async (lookup: Record<string, string | undefined>) => {
    if (lookup.memberNumber) checksState.numberLookups.push(lookup.memberNumber)
    await checksState.lookupGate
    return { duplicates: duplicatesFor(lookup) }
  },
}))
const updateGroupMutateAsync = vi.hoisted(() => vi.fn(() => Promise.resolve()))
const groupLookups = vi.hoisted(() => [] as string[])
vi.mock('~src/queries/groups', () => ({
  useGroup: (groupId: string) => {
    groupLookups.push(groupId)
    return { data: censusState.census ? { title: censusState.census.title } : undefined }
  },
  useAllGroups: () => ({
    data: { censuses: censusState.census ? [{ id: censusState.census.id, title: censusState.census.title }] : [] },
  }),
  useUpdateGroup: () => ({ mutateAsync: updateGroupMutateAsync }),
}))
// The census the row is open in (?census=), read from the router in the app
const censusState = vi.hoisted(() => ({ census: undefined as { id: string; title: string } | undefined }))
vi.mock('./membersNavigation', () => ({
  useCensusParam: () => ({ censusId: censusState.census?.id ?? null }),
}))

const NAME_COLUMNS = [
  { id: 'name', label: 'Name' },
  { id: 'surname', label: 'Surname' },
  { id: 'email', label: 'Email' },
  { id: 'phone', label: 'Phone' },
  { id: 'weight', label: 'Weight' },
  { id: 'password', label: 'Password' },
]
// The columns of the table; the member number's describes add it, as the members list has it
const tableState = vi.hoisted(() => ({ columns: [] as { id: string; label: string }[] }))
vi.mock('../TableProvider', () => ({
  useTable: () => ({ columns: tableState.columns }),
}))

// The name's label carries "(required)" after it
const nameField = () => screen.findByLabelText(/^Name/)
const showMoreDetails = async (user: ReturnType<typeof userEvent.setup>) =>
  user.click(await screen.findByRole('button', { name: 'More details: vote weight and password' }))

describe('MemberNewForm password', () => {
  // hashMemberPassword(ORG, 's3cret'), the shared test vector
  const ORG = '0x00000000000000000000000000000000000000AA'
  const S3CRET_HASH = '2f7e83a0b19a82fa9a5dc6ecc6ff44ec82679ea87012a7187bd3313366bf277e'

  beforeEach(() => {
    tableState.columns = NAME_COLUMNS
    clearMemberDraft()
    addMutate.mockClear()
    invalidateMembers.mockClear()
    setReactProvidersMock({ useOrganization: () => ({ organization: { address: ORG } }) })
  })

  it('hashes the password of a new member', async () => {
    const user = userEvent.setup()
    render(<MemberNewForm onClose={vi.fn()} />)

    await user.type(await nameField(), 'Ada')
    await showMoreDetails(user)
    await user.type(screen.getByLabelText('Password'), 's3cret')
    await user.click(screen.getByRole('button', { name: 'Save member' }))

    await waitFor(() => expect(addMutate).toHaveBeenCalledTimes(1))
    expect(addMutate.mock.calls[0][0]).toEqual({
      members: [expect.objectContaining({ name: 'Ada', password: S3CRET_HASH })],
      labels: [],
    })
    expect(JSON.stringify(addMutate.mock.calls)).not.toContain('s3cret')
  })

  it('sends one request when the form is submitted again while the password hashes', async () => {
    const actual = await vi.importActual<typeof import('@vocdoni/api-client')>('@vocdoni/api-client')
    let release = () => {}
    const hashing = new Promise<void>((resolve) => (release = resolve))
    vi.mocked(hashMemberPassword).mockClear()
    vi.mocked(hashMemberPassword).mockImplementationOnce(async (...args) => {
      await hashing
      return actual.hashMemberPassword(...args)
    })
    const user = userEvent.setup()
    render(<MemberNewForm onClose={vi.fn()} />)

    await user.type(await nameField(), 'Ada')
    await showMoreDetails(user)
    await user.type(screen.getByLabelText('Password'), 's3cret')
    const save = screen.getByRole('button', { name: 'Save member' })
    await user.click(save)
    fireEvent.submit(save.closest('form')!)
    // Let the second submit pass its validation and reach the guard while the first is still hashing
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
      release()
    })

    await waitFor(() => expect(addMutate).toHaveBeenCalledTimes(1))
    expect(hashMemberPassword).toHaveBeenCalledTimes(1)
  })

  it('unfolds and focuses a refused password instead of sending it', async () => {
    vi.mocked(hashMemberPassword).mockClear()
    const user = userEvent.setup()
    render(<MemberNewForm onClose={vi.fn()} />)

    await user.type(await nameField(), 'Ada')
    await showMoreDetails(user)
    await user.type(screen.getByLabelText('Password'), 'abc')
    await user.click(screen.getByRole('button', { name: 'Hide vote weight and password' }))
    expect(screen.getByLabelText('Password')).not.toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Save member' }))

    expect(await screen.findByText('Use at least 6 characters, including a letter and a number.')).toBeVisible()
    expect(screen.getByLabelText('Password')).toBeVisible()
    expect(screen.getByLabelText('Password')).toHaveFocus()
    expect(addMutate).not.toHaveBeenCalled()
    expect(hashMemberPassword).not.toHaveBeenCalled()

    // Fixing the password clears its error, and the section stays open under the focus
    await user.clear(screen.getByLabelText('Password'))
    await user.type(screen.getByLabelText('Password'), 's3cret')
    await waitFor(() =>
      expect(screen.queryByText('Use at least 6 characters, including a letter and a number.')).toBeNull()
    )
    expect(screen.getByLabelText('Password')).toHaveFocus()
    expect(screen.getByLabelText('Password').closest('[hidden]')).toBeNull()
    expect(screen.getByRole('button', { name: 'Hide vote weight and password' })).toHaveAttribute(
      'aria-expanded',
      'true'
    )
  })
})

describe('MemberNewForm saving', () => {
  const ORG = '0x00000000000000000000000000000000000000AA'

  beforeEach(() => {
    tableState.columns = NAME_COLUMNS
    clearMemberDraft()
    addMutate.mockReset()
    invalidateMembers.mockClear()
    checksState.lookupGate = undefined
    setReactProvidersMock({ useOrganization: () => ({ organization: { address: ORG } }) })
  })

  it('adds one member when save is clicked twice while its number check is pending', async () => {
    const user = userEvent.setup()
    let releaseLookup = () => {}
    checksState.lookupGate = new Promise<void>((resolve) => (releaseLookup = resolve))
    tableState.columns = [{ id: 'memberNumber', label: 'Member number' }, ...NAME_COLUMNS]
    render(<MemberNewForm onClose={vi.fn()} />)

    await user.type(await nameField(), 'Ada')
    await user.type(screen.getByLabelText(/^Member number/), '0058')
    const save = screen.getByRole('button', { name: 'Save member' })
    await user.click(save)
    await user.click(save)

    expect(save).toBeDisabled()
    // Discard would close the row while the save still adds the member
    expect(screen.getByRole('button', { name: 'Discard changes' })).toBeDisabled()
    releaseLookup()
    await waitFor(() => expect(addMutate).toHaveBeenCalledTimes(1))
    expect(addMutate).toHaveBeenCalledTimes(1)
  })

  it('sends nothing and keeps the row while the name is empty', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<MemberNewForm onClose={onClose} />)

    await user.click(screen.getByRole('button', { name: 'Save member' }))

    expect(await screen.findByText('Type the name. It is the only detail needed.')).toBeInTheDocument()
    expect(addMutate).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('closes the row once the member is saved', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    addMutate.mockImplementation((_payload, options) => options.onSuccess({ count: 1 }))
    render(<MemberNewForm onClose={onClose} />)

    await user.type(await nameField(), 'Ada')
    await user.click(screen.getByRole('button', { name: 'Save member' }))

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(invalidateMembers).toHaveBeenCalledTimes(1)
    // The toast names the member, so it stays out of session replays
    expect(screen.getByText('You added Ada.')).toHaveClass('ph-no-capture')
  })

  it('drops a refused draft that is still kept once its member is added', async () => {
    const user = userEvent.setup()
    addMutate.mockImplementation((_payload, options) => options.onSuccess({ count: 1 }))
    render(<MemberNewForm onClose={vi.fn()} />)

    await user.type(await nameField(), 'Ada')
    saveMemberDraft({ organization: ORG, processId: 'p', values: { name: 'Old' } })
    await user.click(screen.getByRole('button', { name: 'Save member' }))

    await waitFor(() => expect(addMutate).toHaveBeenCalledTimes(1))
    expect(takeMemberDraft(ORG)).toBeUndefined()
  })

  it('saves on Enter, as the primary button does', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    addMutate.mockImplementation((_payload, options) => options.onSuccess({ count: 1 }))
    render(<MemberNewForm onClose={onClose} />)

    await user.type(await nameField(), 'Ada{Enter}')

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(addMutate).toHaveBeenCalledTimes(1)
  })

  it('keeps the row, empty, with the focus in its first field, on save and add another', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    addMutate.mockImplementation((_payload, options) => options.onSuccess({ count: 1 }))
    render(<MemberNewForm onClose={onClose} />)

    await user.type(await nameField(), 'Ada')
    await user.click(screen.getByRole('button', { name: 'Save and add another' }))

    expect(await screen.findByRole('button', { name: 'Done, close' })).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
    expect(await nameField()).toHaveValue('')
    expect(await nameField()).toHaveFocus()
  })

  it('closes on Escape only when there is nothing to lose', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<MemberNewForm onClose={onClose} />)

    await user.type(await nameField(), 'Ada')
    await user.keyboard('{Escape}')
    expect(onClose).not.toHaveBeenCalled()

    await user.clear(await nameField())
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

describe('MemberNewForm refused add', () => {
  beforeEach(() => {
    tableState.columns = NAME_COLUMNS
  })

  const ORG = '0x00000000000000000000000000000000000000AA'
  const OTHER = '0x00000000000000000000000000000000000000BB'
  // hashMemberPassword(ORG, 's3cret'), the shared test vector
  const S3CRET_HASH = '2f7e83a0b19a82fa9a5dc6ecc6ff44ec82679ea87012a7187bd3313366bf277e'
  const processId = '6650f0c0c0c0c0c0c0c0c0c0'
  const refusal = new ApiError(
    {
      error: 'payment required',
      code: ApiErrorCode.PaymentRequired,
      data: { processId, censusSize: 700, dueCents: 2000, totalCents: 31000 },
    },
    new Response(null, { status: 402 })
  )
  const values = { name: 'Ada', surname: 'Lovelace', email: 'ada@example.com', phone: '', weight: '' }

  // The toast action: clicking it is the user choosing to buy the places for this process
  const offerBuy = () =>
    buyRoomAction.mockImplementation((_error: unknown, onBuy?: (target: unknown) => void) => ({
      label: 'Add voter places',
      onClick: () => onBuy?.({ processId, censusSize: 700, dueCents: 2000 }),
    }))

  const refuseAdd = () => addMutate.mockImplementation((_payload, options) => options.onError(refusal))

  beforeEach(() => {
    clearMemberDraft()
    addMutate.mockReset()
    buyRoomAction.mockReset()
    checksState.lookupGate = undefined
    setReactProvidersMock({ useOrganization: () => ({ organization: { address: ORG } }) })
  })

  afterEach(() => {
    censusState.census = undefined
  })

  it('refuses a second save while a bought draft waits for its number check', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    let releaseLookup = () => {}
    checksState.lookupGate = new Promise<void>((resolve) => (releaseLookup = resolve))
    tableState.columns = [{ id: 'memberNumber', label: 'Member number' }, ...NAME_COLUMNS]
    addMutate.mockImplementation((_payload, options) => options.onSuccess({ count: 1, memberIds: ['m1'] }))
    saveMemberDraft({ organization: ORG, processId, values: { ...values, memberNumber: '0058' } })
    markMemberDraftBought(processId)
    render(<MemberNewForm onClose={onClose} />)

    // Looked up by its text: a loading button hides its label, so it has no accessible name
    const save = (await screen.findByText('Save member')).closest('button')!
    await waitFor(() => expect(save).toBeDisabled())
    expect(screen.getByRole('button', { name: 'Discard changes' })).toBeDisabled()
    await user.click(save)
    releaseLookup()

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(addMutate).toHaveBeenCalledTimes(1)
  })

  it('keeps the refused member once the user chooses to buy, without the plaintext password', async () => {
    const user = userEvent.setup()
    refuseAdd()
    offerBuy()
    render(<MemberNewForm onClose={vi.fn()} />)

    await user.type(await nameField(), 'Ada')
    await showMoreDetails(user)
    await user.type(screen.getByLabelText('Password'), 's3cret')
    await user.click(screen.getByRole('button', { name: 'Save member' }))
    await user.click(await screen.findByRole('button', { name: 'Add voter places' }))

    const draft = takeMemberDraft(ORG)
    expect(draft).toEqual({
      organization: ORG,
      processId,
      values: expect.objectContaining({ name: 'Ada', email: '' }),
      passwordHash: S3CRET_HASH,
      labelIds: [],
      bought: false,
    })
    expect(draft?.values).not.toHaveProperty('password')
    expect(JSON.stringify(draft)).not.toContain('s3cret')
  })

  it('reopens a bought draft with the labels that were ticked, and sends them', async () => {
    const user = userEvent.setup()
    checksState.labels = [{ id: 'l1', name: 'Board' }]
    refuseAdd()
    offerBuy()
    const { unmount } = render(<MemberNewForm onClose={vi.fn()} />)

    await user.click(await screen.findByRole('checkbox', { name: 'Board' }))
    await user.type(await nameField(), 'Ada')
    await user.click(screen.getByRole('button', { name: 'Save member' }))
    await user.click(await screen.findByRole('button', { name: 'Add voter places' }))
    unmount()

    addMutate.mockImplementation((_payload, options) => options.onSuccess({ count: 1, memberIds: ['m1'] }))
    markMemberDraftBought(processId)
    render(<MemberNewForm onClose={vi.fn()} />)

    await waitFor(() => expect(addMutate).toHaveBeenCalledTimes(1))
    expect(addMutate.mock.calls[0][0].labels).toEqual(['l1'])
    expect(await screen.findByRole('checkbox', { name: 'Board' })).toBeChecked()
  })

  it('keeps the census the member was being added to', async () => {
    const user = userEvent.setup()
    censusState.census = { id: 'c1', title: 'Board' }
    refuseAdd()
    offerBuy()
    render(<MemberNewForm onClose={vi.fn()} />)

    await user.type(await nameField(), 'Ada')
    await user.click(screen.getByRole('button', { name: 'Save member' }))
    await user.click(await screen.findByRole('button', { name: 'Add voter places' }))

    expect(takeMemberDraft(ORG, 'c1')).toMatchObject({ processId, censusId: 'c1', bought: false })
  })

  it('keeps nothing when the refusal is not acted on', async () => {
    const user = userEvent.setup()
    refuseAdd()
    offerBuy()
    render(<MemberNewForm onClose={vi.fn()} />)

    await user.type(await nameField(), 'Ada')
    await user.click(screen.getByRole('button', { name: 'Save member' }))
    await screen.findByRole('button', { name: 'Add voter places' })

    expect(takeMemberDraft(ORG)).toBeUndefined()
  })

  it('reopens an unbought draft filled in, with the password empty, and sends nothing', async () => {
    saveMemberDraft({ organization: ORG, processId, values, passwordHash: S3CRET_HASH })
    render(<MemberNewForm onClose={vi.fn()} />)

    expect(await nameField()).toHaveValue('Ada')
    expect(screen.getByLabelText('Surname')).toHaveValue('Lovelace')
    expect(screen.getByRole('button', { name: 'More details: vote weight and password' })).toBeInTheDocument()
    expect(addMutate).not.toHaveBeenCalled()
  })

  it('counts a reopened draft as unsaved, so Escape does not discard it', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    saveMemberDraft({ organization: ORG, processId, values, passwordHash: S3CRET_HASH })
    render(<MemberNewForm onClose={onClose} />)

    expect(await nameField()).toHaveValue('Ada')
    await user.keyboard('{Escape}')

    expect(onClose).not.toHaveBeenCalled()
  })

  it('sends a bought draft once with the kept password hash, closes the row, and reports success', async () => {
    const onClose = vi.fn()
    addMutate.mockImplementation((_payload, options) => options.onSuccess({ count: 1 }))
    saveMemberDraft({ organization: ORG, processId, values, passwordHash: S3CRET_HASH })
    markMemberDraftBought(processId)
    render(
      <StrictMode>
        <MemberNewForm onClose={onClose} />
      </StrictMode>
    )

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(addMutate).toHaveBeenCalledTimes(1)
    expect(invalidateMembers).toHaveBeenCalledTimes(1)
    expect(addMutate.mock.calls[0][0]).toEqual({
      members: [
        expect.objectContaining({ name: 'Ada', surname: 'Lovelace', email: 'ada@example.com', password: S3CRET_HASH }),
      ],
      labels: [],
    })
    expect(takeMemberDraft(ORG)).toBeUndefined()
  })

  it('offers the purchase again when the resend is refused, keeping the fields and the draft', async () => {
    const user = userEvent.setup()
    refuseAdd()
    offerBuy()
    saveMemberDraft({ organization: ORG, processId, values, passwordHash: S3CRET_HASH })
    markMemberDraftBought(processId)
    render(<MemberNewForm onClose={vi.fn()} />)

    await user.click(await screen.findByRole('button', { name: 'Add voter places' }))

    expect(addMutate).toHaveBeenCalledTimes(1)
    expect(await nameField()).toHaveValue('Ada')
    expect(takeMemberDraft(ORG)).toEqual({
      organization: ORG,
      processId,
      values,
      passwordHash: S3CRET_HASH,
      labelIds: [],
      bought: false,
    })
  })

  it('neither shows nor sends another organization draft', async () => {
    saveMemberDraft({ organization: OTHER, processId, values, passwordHash: S3CRET_HASH })
    markMemberDraftBought(processId)
    render(<MemberNewForm onClose={vi.fn()} />)

    expect(await nameField()).toHaveValue('')
    expect(addMutate).not.toHaveBeenCalled()
    expect(takeMemberDraft(OTHER)).toBeUndefined()
  })

  it('sends a typed password instead of the kept hash', async () => {
    const user = userEvent.setup()
    saveMemberDraft({ organization: ORG, processId, values, passwordHash: S3CRET_HASH })
    render(<MemberNewForm onClose={vi.fn()} />)

    await showMoreDetails(user)
    await user.type(screen.getByLabelText('Password'), 'abc123')
    await user.click(screen.getByRole('button', { name: 'Save member' }))

    await waitFor(() => expect(addMutate).toHaveBeenCalledTimes(1))
    const password = addMutate.mock.calls[0][0].members[0].password
    expect(password).toMatch(/^[0-9a-f]{64}$/)
    expect(password).not.toBe(S3CRET_HASH)
  })

  it('still sends the kept password after a character is typed and deleted again', async () => {
    const user = userEvent.setup()
    saveMemberDraft({ organization: ORG, processId, values, passwordHash: S3CRET_HASH })
    render(<MemberNewForm onClose={vi.fn()} />)

    await showMoreDetails(user)
    const password = screen.getByLabelText('Password')
    await user.type(password, 'x')
    await user.clear(password)
    expect(screen.getByText(/a password is set/i)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save member' }))

    await waitFor(() => expect(addMutate).toHaveBeenCalledTimes(1))
    expect(addMutate.mock.calls[0][0]).toEqual({
      members: [expect.objectContaining({ password: S3CRET_HASH })],
      labels: [],
    })
  })
})

describe('MemberNewForm labels', () => {
  const ORG = '0x00000000000000000000000000000000000000AA'
  const LABELS = [
    { id: 'l1', name: 'Board' },
    { id: 'l2', name: 'Staff' },
  ]

  beforeEach(() => {
    tableState.columns = NAME_COLUMNS
    clearMemberDraft()
    addMutate.mockReset()
    addMutate.mockImplementation((_payload, options) => options.onSuccess({ count: 1, memberIds: ['m1'] }))
    checksState.labels = LABELS
    checksState.nextNumber = undefined
    checksState.duplicates = []
    censusState.census = undefined
    setReactProvidersMock({ useOrganization: () => ({ organization: { address: ORG } }) })
  })

  it('sends the ticked labels with the add, and keeps them for save and add another', async () => {
    const user = userEvent.setup()
    render(<MemberNewForm onClose={vi.fn()} />)

    await user.click(await screen.findByRole('checkbox', { name: 'Board' }))
    await user.type(await nameField(), 'Ada')
    await user.click(screen.getByRole('button', { name: 'Save and add another' }))

    await waitFor(() => expect(addMutate).toHaveBeenCalledTimes(1))
    expect(addMutate.mock.calls[0][0].labels).toEqual(['l1'])

    await user.type(await nameField(), 'Grace')
    await user.click(screen.getByRole('button', { name: 'Save member' }))

    await waitFor(() => expect(addMutate).toHaveBeenCalledTimes(2))
    expect(addMutate.mock.calls[1][0].labels).toEqual(['l1'])
  })
})

describe('MemberNewForm deleted labels', () => {
  const ORG = '0x00000000000000000000000000000000000000AA'

  beforeEach(() => {
    tableState.columns = NAME_COLUMNS
    clearMemberDraft()
    addMutate.mockReset()
    addMutate.mockImplementation((_payload, options) => options.onSuccess({ count: 1, memberIds: ['m1'] }))
    checksState.labels = [
      { id: 'l1', name: 'Board' },
      { id: 'l2', name: 'Staff' },
    ]
    checksState.nextNumber = undefined
    checksState.duplicates = []
    censusState.census = undefined
    setReactProvidersMock({ useOrganization: () => ({ organization: { address: ORG } }) })
  })

  it('does not send a ticked label that was deleted since, and shows no pill for it', async () => {
    const user = userEvent.setup()
    const { rerender } = render(<MemberNewForm onClose={vi.fn()} />)
    await user.click(await screen.findByRole('checkbox', { name: 'Staff' }))

    // Staff is deleted while the form is open
    checksState.labels = [{ id: 'l1', name: 'Board' }]
    rerender(<MemberNewForm onClose={vi.fn()} />)
    await user.type(await nameField(), 'Ada')
    await user.click(screen.getByRole('button', { name: 'Save member' }))

    await waitFor(() => expect(addMutate).toHaveBeenCalledTimes(1))
    expect(addMutate.mock.calls[0][0].labels).toEqual([])
  })
})

describe('MemberNewForm next number', () => {
  const ORG = '0x00000000000000000000000000000000000000AA'

  beforeEach(() => {
    tableState.columns = [{ id: 'memberNumber', label: 'Member number' }, ...NAME_COLUMNS]
    clearMemberDraft()
    checksState.labels = []
    checksState.nextNumber = '0341'
    checksState.duplicates = []
    censusState.census = undefined
    setReactProvidersMock({ useOrganization: () => ({ organization: { address: ORG } }) })
  })

  it('fills the member number with the next free one on "Use it"', async () => {
    const user = userEvent.setup()
    render(<MemberNewForm onClose={vi.fn()} />)

    expect(await screen.findByText('0341')).toBeVisible()
    expect(screen.getByText(/The next free one is/)).toHaveTextContent('The next free one is 0341 Use it')
    await user.click(screen.getByRole('button', { name: 'Use it' }))

    expect(screen.getByLabelText(/^Member number/)).toHaveValue('0341')
    expect(screen.queryByRole('button', { name: 'Use it' })).not.toBeInTheDocument()
  })
})

describe('MemberNewForm duplicates', () => {
  const ORG = '0x00000000000000000000000000000000000000AA'
  const MARC = { id: 'm58', name: 'Marc', surname: 'Serra Pons' }

  beforeEach(() => {
    tableState.columns = [{ id: 'memberNumber', label: 'Member number' }, ...NAME_COLUMNS]
    clearMemberDraft()
    addMutate.mockReset()
    addMutate.mockImplementation((_payload, options) => options.onSuccess({ count: 1, memberIds: ['new1'] }))
    checksState.labels = []
    checksState.nextNumber = undefined
    checksState.duplicates = []
    censusState.census = undefined
    setReactProvidersMock({ useOrganization: () => ({ organization: { address: ORG } }) })
  })

  it("blocks a member number that is someone else's, naming them", async () => {
    const user = userEvent.setup()
    checksState.duplicates = [{ member: MARC, matchedBy: ['memberNumber'] }]
    render(<MemberNewForm onClose={vi.fn()} />)

    await user.type(await nameField(), 'Ada')
    await user.type(screen.getByLabelText(/^Member number/), '0058')
    await user.tab()

    expect(await screen.findByText('0058 is already the number of Marc Serra Pons.')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Save member' }))
    expect(addMutate).not.toHaveBeenCalled()
  })

  it('blocks a taken number on Enter, before any blur lookup has landed', async () => {
    checksState.duplicates = [{ member: MARC, matchedBy: ['memberNumber'] }]
    render(<MemberNewForm onClose={vi.fn()} />)

    const number = await screen.findByLabelText(/^Member number/)
    await userEvent.setup().type(await nameField(), 'Ada')
    await userEvent.setup().type(number, '0058')
    fireEvent.submit(number.closest('form')!)

    expect(await screen.findByText('0058 is already the number of Marc Serra Pons.')).toBeVisible()
    expect(addMutate).not.toHaveBeenCalled()
  })

  it('checks a taken number on blur after a refused save, not on every keystroke', async () => {
    const user = userEvent.setup()
    checksState.duplicates = [{ member: MARC, matchedBy: ['memberNumber'] }]
    render(<MemberNewForm onClose={vi.fn()} />)

    await user.type(await nameField(), 'Ada')
    const number = await screen.findByLabelText(/^Member number/)
    await user.type(number, '0058')
    fireEvent.submit(number.closest('form')!)
    expect(await screen.findByText('0058 is already the number of Marc Serra Pons.')).toBeVisible()
    checksState.numberLookups = []

    await user.type(number, '123')
    expect(checksState.numberLookups).toEqual([])

    await user.tab()
    expect(checksState.numberLookups).toEqual([])
  })

  it('shows a national ID hint, and drops it once the ID is edited', async () => {
    const user = userEvent.setup()
    tableState.columns = [...NAME_COLUMNS, { id: 'nationalId', label: 'ID number' }]
    checksState.duplicates = [{ member: MARC, matchedBy: ['nationalId'] }]
    render(<MemberNewForm onClose={vi.fn()} />)

    await user.type(await nameField(), 'Ada')
    await user.type(screen.getByLabelText('ID number'), '12345678Z')
    await user.tab()

    const hint = await screen.findByText('Marc Serra Pons already has this ID number.')
    expect(hint.closest('[role="status"]')).toBeInTheDocument()
    await user.type(screen.getByLabelText('ID number'), '0')
    await waitFor(() => expect(screen.queryByText('Marc Serra Pons already has this ID number.')).toBeNull())
    expect(screen.getByRole('button', { name: 'Save member' })).toBeVisible()
  })

  it('warns on an email that belongs to someone else, and saves anyway', async () => {
    const user = userEvent.setup()
    checksState.duplicates = [{ member: MARC, matchedBy: ['email'] }]
    render(<MemberNewForm onClose={vi.fn()} />)

    await user.type(await nameField(), 'Ada')
    await user.type(screen.getByLabelText(/^Email/), 'marc@example.com')
    await user.tab()

    expect(await screen.findByText('Marc Serra Pons already has this email.')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'It’s another member: save' }))

    await waitFor(() => expect(addMutate).toHaveBeenCalledTimes(1))
  })
})

describe('MemberNewForm census', () => {
  const ORG = '0x00000000000000000000000000000000000000AA'

  beforeEach(() => {
    tableState.columns = NAME_COLUMNS
    clearMemberDraft()
    addMutate.mockReset()
    addMutate.mockImplementation((_payload, options) => options.onSuccess({ count: 1, memberIds: ['new1'] }))
    updateGroupMutateAsync.mockReset()
    updateGroupMutateAsync.mockImplementation(() => Promise.resolve())
    checksState.labels = []
    checksState.nextNumber = undefined
    checksState.duplicates = []
    censusState.census = { id: 'c1', title: 'Board' }
    setReactProvidersMock({ useOrganization: () => ({ organization: { address: ORG } }) })
  })

  it('reads the census title from the groups list, without fetching the census', async () => {
    const user = userEvent.setup()
    groupLookups.length = 0
    render(<MemberNewForm onClose={vi.fn()} />)
    await user.type(await nameField(), 'Ada')
    await user.click(screen.getByRole('button', { name: 'Save member' }))

    await waitFor(() => expect(addMutate).toHaveBeenCalledTimes(1))
    expect(groupLookups).not.toContain('c1')
  })

  it('adds the saved member to the census', async () => {
    const user = userEvent.setup()
    render(<MemberNewForm onClose={vi.fn()} />)

    await user.type(await nameField(), 'Ada')
    await user.click(screen.getByRole('button', { name: 'Save member' }))

    await waitFor(() =>
      expect(updateGroupMutateAsync).toHaveBeenCalledWith({ groupId: 'c1', body: { addMembers: ['new1'] } })
    )
  })

  it('refreshes the member lists only once the census write has landed', async () => {
    const user = userEvent.setup()
    let landCensusWrite = () => {}
    updateGroupMutateAsync.mockImplementation(() => new Promise<void>((resolve) => (landCensusWrite = resolve)))
    invalidateMembers.mockClear()
    render(<MemberNewForm onClose={vi.fn()} />)

    await user.type(await nameField(), 'Ada')
    await user.click(screen.getByRole('button', { name: 'Save member' }))

    await waitFor(() => expect(updateGroupMutateAsync).toHaveBeenCalledTimes(1))
    // A list read now would not hold the member yet, and the refetch would join that read
    expect(invalidateMembers).not.toHaveBeenCalled()
    await act(async () => landCensusWrite())
    await waitFor(() => expect(invalidateMembers).toHaveBeenCalledTimes(1))
  })

  it('says the member was added but not to the census when that write fails, and no success', async () => {
    const user = userEvent.setup()
    updateGroupMutateAsync.mockImplementation(() => Promise.reject(new Error('down')))
    render(<MemberNewForm onClose={vi.fn()} />)

    await user.type(await nameField(), 'Ada')
    await user.click(screen.getByRole('button', { name: 'Save member' }))

    expect(await screen.findByText('You added Ada, but not to “Board”.')).toBeVisible()
    expect(screen.queryByText('You added Ada.')).not.toBeInTheDocument()
  })

  it('says why the census refused the member when the refusal is a census growth payment', async () => {
    const user = userEvent.setup()
    const growth = {
      processId: '6650f0c0c0c0c0c0c0c0c0c0',
      lines: [],
      totalCents: 31000,
      paidCents: 29000,
      dueCents: 2000,
      censusSize: 700,
      currency: 'eur',
    }
    const refusal = new ApiError(
      { error: 'raw', code: ApiErrorCode.PaymentRequired, data: growth },
      new Response(null, { status: 402 })
    )
    updateGroupMutateAsync.mockImplementation(() => Promise.reject(refusal))
    render(<MemberNewForm onClose={vi.fn()} />)

    await user.type(await nameField(), 'Ada')
    await user.click(screen.getByRole('button', { name: 'Save member' }))

    expect(await screen.findByText('You added Ada, but not to “Board”.')).toBeVisible()
    expect(screen.getByText(/beyond what was paid for/)).toBeVisible()
    expect(buyRoomAction).toHaveBeenCalledWith(refusal)
  })

  it('says the member was not added to the census when the add returned no id', async () => {
    const user = userEvent.setup()
    addMutate.mockImplementation((_payload, options) => options.onSuccess({ count: 1 }))
    render(<MemberNewForm onClose={vi.fn()} />)

    await user.type(await nameField(), 'Ada')
    await user.click(screen.getByRole('button', { name: 'Save member' }))

    expect(await screen.findByText('You added Ada, but not to “Board”.')).toBeVisible()
    expect(updateGroupMutateAsync).not.toHaveBeenCalled()
  })

  it('stays busy while the census write is pending, and sends nothing twice', async () => {
    const user = userEvent.setup()
    updateGroupMutateAsync.mockImplementation(() => new Promise(() => {}))
    render(<MemberNewForm onClose={vi.fn()} />)

    await user.type(await nameField(), 'Ada')
    await user.click(screen.getByRole('button', { name: 'Save member' }))

    await waitFor(() => expect(updateGroupMutateAsync).toHaveBeenCalledTimes(1))
    const submit = document.querySelector<HTMLButtonElement>('button[type="submit"]')!
    expect(submit).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Save and add another' })).toBeDisabled()
    fireEvent.submit(submit.closest('form')!)
    expect(addMutate).toHaveBeenCalledTimes(1)
    expect(updateGroupMutateAsync).toHaveBeenCalledTimes(1)
  })
})
