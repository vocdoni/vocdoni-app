import '@testing-library/jest-dom'
import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiErrorCode } from '@vocdoni/api-client'
import { ApiError } from '~components/Auth/api'
import { render } from '~src/test-utils'
import { setReactProvidersMock } from '~src/test-utils-react-providers-mock'
import { type Member } from '~src/queries/members'
import { clearMemberDraft, takeMemberDraft } from './memberDraft'
import { MemberDetailForm } from './MemberRowDetail'

const editMutate = vi.hoisted(() => vi.fn())
const editState = vi.hoisted(() => ({ isPending: false }))
const buyRoomAction = vi.hoisted(() => vi.fn())
const assignMutate = vi.hoisted(() => vi.fn())
const labelsState = vi.hoisted(() => ({ labels: [] as { id: string; name: string; membersCount: number }[] }))

// The toast action needs the router and the signed-in account, which this test does not set up
// The census the form adds to (?census=) is read from the router, which this test does not render
vi.mock('./membersNavigation', () => ({ useCensusParam: () => ({ censusId: null }) }))
vi.mock('~src/queries/groups', () => ({
  useAllGroups: () => ({ data: undefined }),
  useGroup: () => ({ data: undefined }),
  useUpdateGroup: () => ({}),
}))
vi.mock('~components/Pricing/useBuyRoomAction', () => ({
  useBuyRoomAction: () => buyRoomAction,
}))

// The label toggles read the organization's labels, which this test does not set up
vi.mock('~src/queries/labels', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/labels')>()
  return {
    ...actual,
    useLabels: () => ({ data: { labels: labelsState.labels, max: 10 } }),
    useAssignLabels: () => ({ mutateAsync: assignMutate, isPending: false }),
  }
})

vi.mock('~src/queries/members', () => ({
  useAddMembers: () => ({ mutate: vi.fn(), isPending: false }),
  useEditMember: () => ({ mutate: editMutate, isPending: editState.isPending }),
  useMembersCount: () => ({ total: 2, isFetching: false }),
  useDeleteMembers: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }),
  useInvalidateMembers: () => () => Promise.resolve([]),
  useRefetchMemberList: () => () => Promise.resolve([]),
}))

vi.mock('../TableProvider', () => ({
  useTable: () => ({
    columns: [
      { id: 'name', label: 'Name' },
      { id: 'surname', label: 'Surname' },
      { id: 'email', label: 'Email' },
      { id: 'phone', label: 'Phone' },
      { id: 'nationalId', label: 'National ID' },
      { id: 'weight', label: 'Weight' },
      { id: 'password', label: 'Password' },
    ],
    selectedRows: [],
    resetSelectedRows: vi.fn(),
    applyLabelChange: vi.fn(),
  }),
}))

const member = {
  id: 'member-1',
  name: 'Ada',
  surname: 'Lovelace',
  email: 'ada@example.com',
  phone: '+34*****001',
  weight: '5',
} as Member

// hashMemberPassword(ORG, 's3cret'), the shared test vector
const ORG = '0x00000000000000000000000000000000000000AA'

describe('MemberDetailForm edit', () => {
  beforeEach(() => {
    editMutate.mockClear()
    editState.isPending = false
    buyRoomAction.mockReset().mockReturnValue(undefined)
  })

  it('sends only the fields the user changed, an emptied one as an empty string', async () => {
    const user = userEvent.setup()
    render(<MemberDetailForm member={member} onClose={vi.fn()} />)

    await user.clear(await screen.findByLabelText('Email'))
    await user.clear(screen.getByLabelText(/^Name/))
    await user.type(screen.getByLabelText(/^Name/), 'Augusta')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    // surname and the hidden phone were not touched, so they are left out and kept
    expect(editMutate).toHaveBeenCalledTimes(1)
    expect(editMutate.mock.calls[0][0]).toEqual({ id: 'member-1', name: 'Augusta', email: '' })
  })

  it('saves an email change on a member imported with a surname only', async () => {
    const user = userEvent.setup()
    render(<MemberDetailForm member={{ ...member, name: '' }} onClose={vi.fn()} />)

    const email = await screen.findByLabelText('Email')
    await user.clear(email)
    await user.type(email, 'lovelace@example.com')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(editMutate).toHaveBeenCalledTimes(1)
    expect(editMutate.mock.calls[0][0]).toEqual({ id: 'member-1', email: 'lovelace@example.com' })
  })

  it('refuses to clear the name of a member who has no surname', async () => {
    const user = userEvent.setup()
    render(<MemberDetailForm member={{ ...member, surname: '' }} onClose={vi.fn()} />)

    await user.clear(await screen.findByLabelText(/^Name/))
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByText('Type the name or the surname. One of them is needed.')).toBeInTheDocument()
    expect(editMutate).not.toHaveBeenCalled()
  })

  it('clears the name error as soon as a surname is typed', async () => {
    const user = userEvent.setup()
    render(<MemberDetailForm member={{ ...member, surname: '' }} onClose={vi.fn()} />)

    await user.clear(await screen.findByLabelText(/^Name/))
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByText('Type the name or the surname. One of them is needed.')).toBeInTheDocument()

    await user.type(screen.getByLabelText(/^Surname/), 'Byron')
    await waitFor(() =>
      expect(screen.queryByText('Type the name or the surname. One of them is needed.')).not.toBeInTheDocument()
    )
  })

  it('offers Add voter places on a census-growth refusal of the edit', async () => {
    const user = userEvent.setup()
    const onBuyRoom = vi.fn()
    const refusal = new ApiError(
      {
        error: 'payment required',
        code: ApiErrorCode.PaymentRequired,
        data: { processId: '6650f0c0c0c0c0c0c0c0c0c0', censusSize: 700, dueCents: 2000, totalCents: 31000 },
      },
      new Response(null, { status: 402 })
    )
    buyRoomAction.mockReturnValue({ label: 'Add voter places', onClick: onBuyRoom })
    editMutate.mockImplementation((_payload, options) => options.onError(refusal))
    render(<MemberDetailForm member={member} onClose={vi.fn()} />)

    await user.clear(await screen.findByLabelText('Email'))
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    await user.click(await screen.findByRole('button', { name: 'Add voter places' }))

    expect(buyRoomAction).toHaveBeenCalledWith(refusal)
    expect(onBuyRoom).toHaveBeenCalledTimes(1)
  })

  it('sends an emptied phone so the stored one is cleared', async () => {
    const user = userEvent.setup()
    render(<MemberDetailForm member={member} onClose={vi.fn()} />)

    const phone = await screen.findByLabelText('Phone')
    await user.type(phone, '123')
    await user.clear(phone)
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(editMutate.mock.calls[0][0]).toEqual({ id: 'member-1', phone: '' })
  })

  it('warns that the stored phone will be removed once the field is emptied', async () => {
    const user = userEvent.setup()
    render(<MemberDetailForm member={member} onClose={vi.fn()} />)

    const phone = await screen.findByLabelText('Phone')
    expect(screen.queryByText(/will be removed/)).not.toBeInTheDocument()

    await user.type(phone, '1')
    expect(screen.queryByText(/will be removed/)).not.toBeInTheDocument()

    await user.clear(phone)
    expect(screen.getByText(/will be removed/)).toBeInTheDocument()
  })

  it('keeps Save changes disabled while nothing changed, and sends nothing', async () => {
    const user = userEvent.setup()
    render(<MemberDetailForm member={member} onClose={vi.fn()} />)

    const save = await screen.findByRole('button', { name: 'Save changes' })
    expect(save).toBeDisabled()
    await user.click(save)

    expect(editMutate).not.toHaveBeenCalled()
  })

  it('does not blank the form after a successful edit, while the row closes', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    editMutate.mockImplementation((_payload, options) => options.onSuccess())
    render(<MemberDetailForm member={member} onClose={onClose} />)

    await user.type(await screen.findByLabelText(/^Name/), 'X')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(editMutate).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(screen.getByLabelText(/^Name/)).toHaveValue('Ada')
    expect(screen.getByLabelText('Surname')).toHaveValue('Lovelace')
  })

  it('keeps typed values but refreshes untouched fields when the same member is refetched', async () => {
    const user = userEvent.setup()
    const { rerender } = render(<MemberDetailForm member={member} onClose={vi.fn()} />)

    await user.type(await screen.findByLabelText(/^Name/), 'X')
    rerender(<MemberDetailForm member={{ ...member, surname: 'Byron' }} onClose={vi.fn()} />)

    expect(screen.getByLabelText(/^Name/)).toHaveValue('AdaX')
    expect(screen.getByLabelText('Surname')).toHaveValue('Byron')
  })

  it('blanks a field the refetched member no longer has', async () => {
    const { rerender } = render(<MemberDetailForm member={member} onClose={vi.fn()} />)

    expect(await screen.findByLabelText('Surname')).toHaveValue('Lovelace')
    const { surname: _surname, ...withoutSurname } = member
    rerender(<MemberDetailForm member={withoutSurname as Member} onClose={vi.fn()} />)

    expect(screen.getByLabelText('Surname')).toHaveValue('')
  })

  it('discards edits abandoned with Close when the row is opened again', async () => {
    const user = userEvent.setup()
    const { unmount } = render(<MemberDetailForm member={member} onClose={vi.fn()} />)

    await user.type(await screen.findByLabelText(/^Name/), 'X')
    unmount()
    render(<MemberDetailForm member={member} onClose={vi.fn()} />)

    expect(await screen.findByLabelText(/^Name/)).toHaveValue('Ada')
  })

  it('drops the error of an untouched field once a refetch replaces its value', async () => {
    const user = userEvent.setup()
    const { rerender } = render(<MemberDetailForm member={{ ...member, email: 'not-an-email' }} onClose={vi.fn()} />)

    await user.type(await screen.findByLabelText(/^Name/), 'X')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByText(/invalid email/i)).toBeInTheDocument()

    rerender(<MemberDetailForm member={{ ...member, email: 'ada@example.com' }} onClose={vi.fn()} />)

    expect(screen.getByLabelText('Email')).toHaveValue('ada@example.com')
    expect(screen.queryByText(/invalid email/i)).not.toBeInTheDocument()
    // A FieldRoot update trails the rerender; flush it inside act
    await act(async () => {})
  })

  it('still sends the phone removal after a refetch of the same member', async () => {
    const user = userEvent.setup()
    const { rerender } = render(<MemberDetailForm member={member} onClose={vi.fn()} />)

    const phone = await screen.findByLabelText('Phone')
    await user.type(phone, '1')
    await user.clear(phone)
    rerender(<MemberDetailForm member={{ ...member, surname: 'Byron' }} onClose={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(editMutate.mock.calls[0][0]).toEqual({ id: 'member-1', phone: '' })
  })

  it('stops treating an edit as a change once a refetch brings the same value', async () => {
    const user = userEvent.setup()
    const { rerender } = render(<MemberDetailForm member={member} onClose={vi.fn()} />)

    const name = await screen.findByLabelText(/^Name/)
    await user.clear(name)
    await user.type(name, 'Augusta')
    rerender(<MemberDetailForm member={{ ...member, name: 'Augusta' }} onClose={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(editMutate).not.toHaveBeenCalled()
  })

  it('keeps nothing for a refused edit', async () => {
    const user = userEvent.setup()
    const processId = '6650f0c0c0c0c0c0c0c0c0c0'
    const refusal = new ApiError(
      {
        error: 'payment required',
        code: ApiErrorCode.PaymentRequired,
        data: { processId, censusSize: 700, dueCents: 2000, totalCents: 31000 },
      },
      new Response(null, { status: 402 })
    )
    clearMemberDraft()
    setReactProvidersMock({ useOrganization: () => ({ organization: { address: ORG } }) })
    editMutate.mockImplementation((_payload, options) => options.onError(refusal))
    buyRoomAction.mockImplementation((_error: unknown, onBuy?: (target: unknown) => void) => ({
      label: 'Add voter places',
      onClick: () => onBuy?.({ processId, censusSize: 700, dueCents: 2000 }),
    }))
    render(<MemberDetailForm member={member} onClose={vi.fn()} />)

    await user.clear(await screen.findByLabelText('Email'))
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    await user.click(await screen.findByRole('button', { name: 'Add voter places' }))

    expect(buyRoomAction).toHaveBeenCalledWith(refusal)
    expect(takeMemberDraft(ORG)).toBeUndefined()
  })

  it('focuses the first field when it opens', async () => {
    render(<MemberDetailForm member={member} onClose={vi.fn()} />)

    expect(await screen.findByLabelText(/^Name/)).toHaveFocus()
  })

  it('shows Close while nothing changed, and Save changes stays disabled until it does', async () => {
    const user = userEvent.setup()
    render(<MemberDetailForm member={member} onClose={vi.fn()} />)

    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument()

    await user.type(await screen.findByLabelText(/^Name/), 'X')

    expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument()
  })

  it('discards the changes and closes the row from Discard changes', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<MemberDetailForm member={member} onClose={onClose} />)

    await user.type(await screen.findByLabelText(/^Name/), 'X')
    await user.click(screen.getByRole('button', { name: 'Discard changes' }))

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(editMutate).not.toHaveBeenCalled()
  })

  it('closes on Escape when nothing changed', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<MemberDetailForm member={member} onClose={onClose} />)

    await screen.findByLabelText(/^Name/)
    await user.keyboard('{Escape}')

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('keeps the row open while a save is in flight, from Close and Escape alike', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    editState.isPending = true
    render(<MemberDetailForm member={member} onClose={onClose} />)

    await screen.findByLabelText(/^Name/)
    expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled()
    await user.keyboard('{Escape}')

    expect(onClose).not.toHaveBeenCalled()
  })

  it('closes on Escape only while nothing changed', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<MemberDetailForm member={member} onClose={onClose} />)

    const name = await screen.findByLabelText(/^Name/)
    await user.type(name, 'X')
    await user.keyboard('{Escape}')
    expect(onClose).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Discard changes' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('never prints the stored national ID, and sends none it did not change', async () => {
    const user = userEvent.setup()
    render(<MemberDetailForm member={{ ...member, nationalId: '12345678Z' }} onClose={vi.fn()} />)

    const nationalId = await screen.findByLabelText('National ID')
    expect(nationalId).toHaveValue('')
    // only the last four characters show, as the placeholder
    expect(nationalId).toHaveAttribute('placeholder', '•••678Z')
    expect(screen.getByText(/id number hidden/i)).toBeInTheDocument()

    await user.type(screen.getByLabelText(/^Name/), 'X')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(editMutate.mock.calls[0][0]).toEqual({ id: 'member-1', name: 'AdaX' })
  })

  it('sends an emptied national ID once it was stored, after warning', async () => {
    const user = userEvent.setup()
    render(<MemberDetailForm member={{ ...member, nationalId: '*****6789' }} onClose={vi.fn()} />)

    const nationalId = await screen.findByLabelText('National ID')
    await user.type(nationalId, 'x')
    await user.clear(nationalId)
    expect(screen.getByText(/stored ID number will be removed/i)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(editMutate.mock.calls[0][0]).toEqual({ id: 'member-1', nationalId: '' })
  })
})

describe('MemberDetailForm password', () => {
  const S3CRET_HASH = '2f7e83a0b19a82fa9a5dc6ecc6ff44ec82679ea87012a7187bd3313366bf277e'
  const withPassword = { ...member, hasPassword: true }

  beforeEach(() => {
    editMutate.mockClear()
    setReactProvidersMock({ useOrganization: () => ({ organization: { address: ORG } }) })
  })

  it('masks the password input and leaves it blank', async () => {
    render(<MemberDetailForm member={withPassword} onClose={vi.fn()} />)

    const password = await screen.findByLabelText('Password')
    expect(password).toHaveAttribute('type', 'password')
    expect(password).toHaveValue('')
    expect(screen.getByText(/a password is set/i)).toBeInTheDocument()
  })

  it('sends the hash of a typed password, never the plaintext', async () => {
    const user = userEvent.setup()
    render(<MemberDetailForm member={member} onClose={vi.fn()} />)

    await user.type(await screen.findByLabelText('Password'), '  s3cret ')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() => expect(editMutate).toHaveBeenCalledTimes(1))
    expect(editMutate.mock.calls[0][0]).toEqual({ id: 'member-1', password: S3CRET_HASH })
    expect(JSON.stringify(editMutate.mock.calls)).not.toContain('s3cret')
  })

  it('rejects a typed password that does not meet the requirements, without calling the API', async () => {
    const user = userEvent.setup()
    render(<MemberDetailForm member={member} onClose={vi.fn()} />)

    await user.type(await screen.findByLabelText('Password'), 'abc')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByText('Use at least 6 characters, including a letter and a number.')).toBeInTheDocument()
    expect(editMutate).not.toHaveBeenCalled()
  })

  it('sends the hash of a password that meets the requirements', async () => {
    const user = userEvent.setup()
    render(<MemberDetailForm member={member} onClose={vi.fn()} />)

    await user.type(await screen.findByLabelText('Password'), 'abc123')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() => expect(editMutate).toHaveBeenCalledTimes(1))
    expect(editMutate.mock.calls[0][0]).toEqual({ id: 'member-1', password: expect.stringMatching(/^[0-9a-f]{64}$/) })
  })

  it('keeps a stored password the user did not touch', async () => {
    const user = userEvent.setup()
    render(<MemberDetailForm member={withPassword} onClose={vi.fn()} />)

    await user.type(await screen.findByLabelText(/^Name/), 'X')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(editMutate.mock.calls[0][0]).toEqual({ id: 'member-1', name: 'AdaX' })
  })

  it('clears a stored password once the field is emptied, after warning', async () => {
    const user = userEvent.setup()
    render(<MemberDetailForm member={withPassword} onClose={vi.fn()} />)

    const password = await screen.findByLabelText('Password')
    await user.type(password, 'x')
    await user.clear(password)
    expect(screen.getByText(/stored password will be removed/i)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() => expect(editMutate).toHaveBeenCalledTimes(1))
    expect(editMutate.mock.calls[0][0]).toEqual({ id: 'member-1', password: '' })
  })
})

describe('MemberDetailForm labels', () => {
  beforeEach(() => {
    labelsState.labels = [{ id: 'l1', name: 'Board', membersCount: 0 }]
    assignMutate.mockReset().mockResolvedValue({ matched: 1, labels: [{ id: 'l1', added: 1, removed: 0 }] })
  })

  it('ticks a label at once without making the form a change', async () => {
    const user = userEvent.setup()
    const onEditsChange = vi.fn()
    render(<MemberDetailForm member={member} onClose={vi.fn()} onEditsChange={onEditsChange} />)
    await user.click(screen.getByRole('checkbox', { name: 'Board' }))

    await waitFor(() => expect(assignMutate).toHaveBeenCalledTimes(1))
    expect(assignMutate).toHaveBeenCalledWith({ add: ['l1'], memberIds: ['member-1'] })
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled()
    expect(onEditsChange).not.toHaveBeenCalledWith(expect.objectContaining({ hasChanges: true }))
  })
})
