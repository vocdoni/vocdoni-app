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

vi.mock('../TableProvider', () => ({
  useTable: () => ({
    columns: [
      { id: 'name', label: 'Name' },
      { id: 'surname', label: 'Surname' },
      { id: 'email', label: 'Email' },
      { id: 'phone', label: 'Phone' },
      { id: 'weight', label: 'Weight' },
      { id: 'password', label: 'Password' },
    ],
  }),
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
    expect(addMutate.mock.calls[0][0]).toEqual([expect.objectContaining({ name: 'Ada', password: S3CRET_HASH })])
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
    clearMemberDraft()
    addMutate.mockReset()
    invalidateMembers.mockClear()
    setReactProvidersMock({ useOrganization: () => ({ organization: { address: ORG } }) })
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
    addMutate.mockImplementation((_payload, options) => options.onSuccess())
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
    addMutate.mockImplementation((_payload, options) => options.onSuccess())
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
    addMutate.mockImplementation((_payload, options) => options.onSuccess())
    render(<MemberNewForm onClose={onClose} />)

    await user.type(await nameField(), 'Ada{Enter}')

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(addMutate).toHaveBeenCalledTimes(1)
  })

  it('keeps the row, empty, with the focus in its first field, on save and add another', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    addMutate.mockImplementation((_payload, options) => options.onSuccess())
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
    setReactProvidersMock({ useOrganization: () => ({ organization: { address: ORG } }) })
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
      bought: false,
    })
    expect(draft?.values).not.toHaveProperty('password')
    expect(JSON.stringify(draft)).not.toContain('s3cret')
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
    addMutate.mockImplementation((_payload, options) => options.onSuccess())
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
    expect(addMutate.mock.calls[0][0]).toEqual([
      expect.objectContaining({ name: 'Ada', surname: 'Lovelace', email: 'ada@example.com', password: S3CRET_HASH }),
    ])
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
    const password = addMutate.mock.calls[0][0][0].password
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
    expect(addMutate.mock.calls[0][0]).toEqual([expect.objectContaining({ password: S3CRET_HASH })])
  })
})
