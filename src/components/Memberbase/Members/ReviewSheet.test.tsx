import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiErrorCode } from '@vocdoni/api-client'
import { ApiError, ErrorCode } from '~components/Auth/api'
import { render } from '~src/test-utils'
import type { ReviewQueueItem } from '~src/queries/member-imports'
import type { Member } from '~src/queries/members'
import { ReviewSheet } from './ReviewSheet'

const mocks = vi.hoisted(() => ({
  resolve: vi.fn(),
  drop: vi.fn(),
  toast: vi.fn(),
  invalidate: vi.fn(() => Promise.resolve([])),
}))

vi.mock('~components/Toast', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~components/Toast')>()),
  useToast: () => mocks.toast,
}))

const buyRoomAction = vi.hoisted(() => vi.fn())

// The toast action needs the router and the signed-in account, which this test does not set up
vi.mock('~components/Pricing/useBuyRoomAction', () => ({
  useBuyRoomAction: () => buyRoomAction,
}))

vi.mock('~src/queries/member-imports', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/member-imports')>()
  return {
    ...actual,
    useResolveReviewItem: () => ({ mutate: mocks.resolve, isPending: false, variables: undefined }),
    useDropReviewItems: () => ({ mutate: mocks.drop, isPending: false }),
  }
})

vi.mock('~src/queries/members', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/members')>()
  return { ...actual, useInvalidateMembers: () => mocks.invalidate }
})

const member = (overrides: Partial<Member>): Member => ({
  memberNumber: '',
  name: '',
  surname: '',
  email: '',
  password: '',
  phone: '',
  nationalId: '',
  birthDate: '',
  ...overrides,
})

// The file's Ona Sala Prat, against Ona Sala (0012) and Anna Vidal (0044) of the list
const item = (overrides: Partial<ReviewQueueItem> = {}): ReviewQueueItem => ({
  id: 'r1',
  reason: 'multipleMatches',
  createdAt: '2026-12-01T10:00:00Z',
  source: { importId: 'i1', name: 'socis.xlsx', row: 14 },
  member: member({
    id: undefined,
    memberNumber: '0012',
    name: 'Ona',
    surname: 'Sala Prat',
    email: 'ona@example.cat',
    birthDate: '1990-01-02',
    phone: '600111222',
  }),
  candidates: [
    member({
      id: 'm1',
      memberNumber: '0012',
      name: 'Ona',
      surname: 'Sala',
      email: 'Ona@example.cat',
      birthDate: '1990-01-02',
      phone: '600999888',
    }),
    member({ id: 'm2', memberNumber: '0044', name: 'Anna', surname: 'Vidal', email: '', birthDate: '' }),
  ],
  ...overrides,
})

const renderSheet = (sheet: ReviewQueueItem = item()) => {
  const onClose = vi.fn()
  const onAnswered = vi.fn()
  render(<ReviewSheet item={sheet} onClose={onClose} onAnswered={onAnswered} />)
  return { onClose, onAnswered }
}

// A row header holds the label and, for the phone, its note: the label is matched as the start of the name
const rowOf = (label: string) =>
  screen.getByRole('rowheader', { name: new RegExp(`^${label}`) }).closest('tr') as HTMLElement

beforeEach(() => {
  mocks.resolve.mockReset().mockImplementation((_vars, options) => options.onSuccess({ id: 'r1' }))
  mocks.drop.mockReset().mockImplementation((_vars, options) => options.onSuccess({ count: 1 }))
  mocks.toast.mockReset()
  mocks.invalidate.mockClear()
  buyRoomAction.mockReset().mockImplementation(() => ({ label: 'Add voter places', onClick: vi.fn() }))
})

describe('ReviewSheet compare', () => {
  it('compares in three columns: the field, the list, the file', async () => {
    renderSheet()
    await screen.findByRole('radio', { name: /Anna Vidal/ })

    expect(screen.getAllByRole('columnheader')).toHaveLength(3)
    expect(screen.queryByText('Different')).not.toBeInTheDocument()
    expect(screen.queryByText('Same')).not.toBeInTheDocument()
  })

  it('marks a differing value on the file side, and not one that only differs in case', async () => {
    renderSheet()
    await screen.findByRole('radio', { name: /Anna Vidal/ })

    expect(within(rowOf('Name and surname')).getByText('(different)')).toBeInTheDocument()
    // Emails match regardless of case
    expect(within(rowOf('Email')).queryByText('(different)')).not.toBeInTheDocument()
    expect(within(rowOf('Phone')).getByText('Can’t be compared')).toBeInTheDocument()
  })

  it('prints a birth date as the locale writes it, not as typed', async () => {
    renderSheet()
    await screen.findByRole('radio', { name: /Anna Vidal/ })

    expect(within(rowOf('Birth date')).getAllByText('01/02/1990')).toHaveLength(2)
    expect(screen.queryByText('1990-01-02')).not.toBeInTheDocument()
  })

  it('says where the row comes from, and its number in the file', async () => {
    renderSheet()
    await screen.findByRole('radio', { name: /Anna Vidal/ })

    expect(screen.getByText('Import of 12/1 (socis.xlsx), no. 0012')).toBeInTheDocument()
    expect(screen.getByText('May be someone you already have')).toBeInTheDocument()
    expect(
      screen.getByRole('heading', {
        name: 'Ona Sala Prat matches more than one member of your list. Is it one of them?',
      })
    ).toBeInTheDocument()
  })

  it('asks about an email shared with another name in the data of both members', async () => {
    renderSheet(item({ reason: 'nameMismatch' }))
    await screen.findByRole('radio', { name: /Ona Sala/ })

    expect(
      screen.getByRole('heading', {
        name: 'The email ona@example.cat belongs to Ona Sala in your list, and to Ona Sala Prat in the file. Is it the same member?',
      })
    ).toBeInTheDocument()
  })

  it('asks to add a row repeated in the file as a member, with a button saying so', () => {
    renderSheet(item({ reason: 'duplicateInFile', candidates: [] }))

    expect(
      screen.getByRole('heading', {
        name: 'Ona Sala Prat is in the file more than once. Add this row as a member too?',
      })
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Yes, add it as a new member' })).toBeEnabled()
    expect(screen.queryByText('No member of your list matches this one.')).not.toBeInTheDocument()
  })

  it('compares the first candidate, and switches to another one picked from the list', async () => {
    const user = userEvent.setup()
    renderSheet()

    expect(within(rowOf('Name and surname')).getByText('Ona Sala')).toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: /Anna Vidal/ }))

    expect(within(rowOf('Name and surname')).getByText('Anna Vidal')).toBeInTheDocument()
    expect(within(rowOf('Member number')).getByText('0044')).toBeInTheDocument()
  })

  it('offers no candidate radio list with a single candidate', () => {
    renderSheet(item({ candidates: [item().candidates[0]] }))

    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
  })

  it('leaves only "No, they are two different members" when there is no candidate', () => {
    renderSheet(item({ candidates: [] }))

    expect(screen.queryByRole('button', { name: 'Yes, it’s the same member' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'No, they are two different members' })).toBeEnabled()
  })
})

describe('ReviewSheet answers', () => {
  it('"Yes" resolves the item as an update of the member picked, then moves on', async () => {
    const user = userEvent.setup()
    const { onAnswered } = renderSheet()

    await user.click(screen.getByRole('radio', { name: /Anna Vidal/ }))
    await user.click(screen.getByRole('button', { name: 'Yes, it’s the same member' }))

    expect(mocks.resolve).toHaveBeenCalledWith(
      { itemId: 'r1', resolution: { action: 'update', memberId: 'm2' } },
      expect.anything()
    )
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ type: 'success' }))
    expect(onAnswered).toHaveBeenCalledWith('r1')
  })

  it('"No" resolves the item as a new member, then moves on', async () => {
    const user = userEvent.setup()
    const { onAnswered } = renderSheet()

    await user.click(screen.getByRole('button', { name: 'No, they are two different members' }))

    expect(mocks.resolve).toHaveBeenCalledWith({ itemId: 'r1', resolution: { action: 'create' } }, expect.anything())
    expect(onAnswered).toHaveBeenCalledWith('r1')
  })

  it('"Don\'t import it" drops the one item, with no confirmation, then moves on', async () => {
    const user = userEvent.setup()
    const { onAnswered } = renderSheet()

    await user.click(screen.getByRole('button', { name: 'Don’t import it' }))

    expect(mocks.drop).toHaveBeenCalledWith({ ids: ['r1'] }, expect.anything())
    expect(onAnswered).toHaveBeenCalledWith('r1')
  })

  it('"I\'ll look later" closes the sheet and answers nothing', async () => {
    const user = userEvent.setup()
    const { onClose, onAnswered } = renderSheet()

    await user.click(screen.getByRole('button', { name: 'I’ll look later' }))

    expect(onClose).toHaveBeenCalled()
    expect(mocks.resolve).not.toHaveBeenCalled()
    expect(mocks.drop).not.toHaveBeenCalled()
    expect(onAnswered).not.toHaveBeenCalled()
  })

  it('an item answered elsewhere (40191) closes the sheet, says so and refreshes the members', async () => {
    const user = userEvent.setup()
    mocks.resolve.mockImplementation((_vars, options) =>
      options.onError(new ApiError({ error: 'not found', code: ErrorCode.ReviewItemNotFound }))
    )
    const { onClose, onAnswered } = renderSheet()

    await user.click(screen.getByRole('button', { name: 'No, they are two different members' }))

    expect(onClose).toHaveBeenCalled()
    expect(onAnswered).not.toHaveBeenCalled()
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Someone already answered this one.' }))
    expect(mocks.invalidate).toHaveBeenCalled()
  })

  it('a resolve with errors still moves on, and says in a warning that censuses were not updated, not why', async () => {
    const user = userEvent.setup()
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.resolve.mockImplementation((_vars, options) =>
      options.onSuccess({ id: 'r1', errors: ['the census could not take Ona Sala'] })
    )
    const { onClose, onAnswered } = renderSheet()

    await user.click(screen.getByRole('button', { name: 'No, they are two different members' }))

    // The server has resolved the item already, so it is not kept on screen
    expect(onAnswered).toHaveBeenCalledWith('r1')
    expect(onClose).not.toHaveBeenCalled()
    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'warning',
        title: 'The member was added as a new member.',
        description: 'Some censuses could not be updated with this member. Check your censuses.',
      })
    )
    expect(JSON.stringify(mocks.toast.mock.calls)).not.toContain('Ona Sala')
    expect(consoleError).toHaveBeenCalledWith(expect.any(String), ['the census could not take Ona Sala'])
    consoleError.mockRestore()
  })

  it.each([
    [ErrorCode.MembersLimitReached, 'Your organization has reached its member limit, so this member cannot be added.'],
    [ErrorCode.DuplicateConflict, 'This member is already in your list. Answer “Yes, it’s the same member” instead.'],
    [
      ErrorCode.UpdateWouldCreateDuplicates,
      'Another member of a census would end up with the same sign-in details. Change one of them, then answer again.',
    ],
    [ErrorCode.ImportInProgress, 'Another import is still running. Try again when it ends.'],
    [
      ErrorCode.PublishInProgress,
      'A vote this member would join is being published right now. Wait a moment, then answer again.',
    ],
  ])('a refused answer (%i) says why, and keeps the sheet open', async (code, reason) => {
    const user = userEvent.setup()
    mocks.resolve.mockImplementation((_vars, options) =>
      options.onError(new ApiError({ error: 'raw backend text', code }))
    )
    const { onClose, onAnswered } = renderSheet()

    await user.click(screen.getByRole('button', { name: 'No, they are two different members' }))

    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'error', title: 'Your answer was not saved.', description: reason })
    )
    expect(JSON.stringify(mocks.toast.mock.calls)).not.toContain('raw backend text')
    expect(onAnswered).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('a census refusal for growth due (402) says what it costs, not "Try again"', async () => {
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
    mocks.resolve.mockImplementation((_vars, options) =>
      options.onError(
        new ApiError(
          { error: 'raw', code: ApiErrorCode.PaymentRequired, data: growth },
          new Response(null, { status: 402 })
        )
      )
    )
    renderSheet()

    await user.click(screen.getByRole('button', { name: 'No, they are two different members' }))

    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'error',
        title: 'Your answer was not saved.',
        description: expect.stringContaining('beyond what was paid for'),
        action: expect.objectContaining({ label: 'Add voter places' }),
      })
    )
    expect(buyRoomAction).toHaveBeenCalledWith(expect.objectContaining({ message: expect.any(String) }))
  })

  it('a census refusal for a quote only a custom quote can settle (40176) says so', async () => {
    const user = userEvent.setup()
    mocks.resolve.mockImplementation((_vars, options) =>
      options.onError(
        new ApiError({ error: 'raw', code: ApiErrorCode.QuoteRequired }, new Response(null, { status: 422 }))
      )
    )
    renderSheet()

    await user.click(screen.getByRole('button', { name: 'No, they are two different members' }))

    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'error',
        title: 'Your answer was not saved.',
        description: expect.stringContaining('needs a custom quote'),
      })
    )
  })

  it('an unknown refusal keeps the generic message', async () => {
    const user = userEvent.setup()
    mocks.resolve.mockImplementation((_vars, options) => options.onError(new Error('network down')))
    renderSheet()

    await user.click(screen.getByRole('button', { name: 'No, they are two different members' }))

    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'error', title: 'Could not save your answer. Try again.' })
    )
  })

  it('says the file replaces the values but not the password, when the file row has one', async () => {
    renderSheet(item({ member: { ...item().member, hasPassword: true } }))
    await screen.findByRole('radio', { name: /Anna Vidal/ })

    expect(
      screen.getByText(
        'The member is renamed Ona Sala Prat. The file’s values replace the current ones, except the password, which is kept. Empty cells erase nothing.'
      )
    ).toBeInTheDocument()
  })

  it('counts the members that match past the candidates it lists', async () => {
    renderSheet(item({ candidateCount: 12 }))

    expect(await screen.findByText('And 2 more members match. They are not listed here.')).toBeInTheDocument()
  })

  it('shows no more count when every match the row keeps is listed', async () => {
    const candidates = Array.from({ length: 9 }, (_, i) =>
      member({ id: `c${i}`, name: 'Ona', surname: `Sala ${i}`, memberNumber: `${i}` })
    )
    renderSheet(item({ candidates, candidateCount: 10 }))

    expect(await screen.findAllByRole('radio')).toHaveLength(9)
    expect(screen.queryByText(/more members? match/)).not.toBeInTheDocument()
  })

  it('names the position in the import when the file has no name', async () => {
    renderSheet(item({ source: { row: 14 } }))
    await screen.findByRole('radio', { name: /Anna Vidal/ })

    expect(screen.getByText('Member 14 of the import, no. 0012')).toBeInTheDocument()
  })

  it('moves focus to the question when the next item replaces the answered one', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const onAnswered = vi.fn()
    const { rerender } = render(<ReviewSheet item={item()} onClose={onClose} onAnswered={onAnswered} />)
    const question = 'Ona Sala Prat matches more than one member of your list. Is it one of them?'
    const heading = screen.getByRole('heading', { name: question })
    await user.click(screen.getByRole('button', { name: 'No, they are two different members' }))
    expect(heading).not.toHaveFocus()

    rerender(<ReviewSheet item={item({ id: 'r2' })} onClose={onClose} onAnswered={onAnswered} />)

    expect(screen.getByRole('heading', { name: question })).toHaveFocus()
  })

  it('never prints a stored phone: only that there is one', async () => {
    renderSheet()
    await screen.findByRole('radio', { name: /Anna Vidal/ })

    expect(document.body.textContent).not.toContain('600999888')
    expect(document.body.textContent).not.toContain('600111222')
    expect(within(rowOf('Phone')).getByText('Can’t be compared')).toBeInTheDocument()
  })

  it('compares names without their accents, and other fields as before', async () => {
    renderSheet(
      item({
        member: member({ name: 'Núria', surname: 'Ferrér', memberNumber: '0012' }),
        candidates: [member({ id: 'm1', name: 'Nuria', surname: 'Ferrer', memberNumber: '0012' })],
      })
    )

    expect(within(rowOf('Name and surname')).queryByText('(different)')).not.toBeInTheDocument()
  })
})

describe('ReviewSheet answers say what they do', () => {
  it('says that "Yes" gives the file’s name when the two names differ', async () => {
    renderSheet()
    await screen.findByRole('radio', { name: /Anna Vidal/ })

    expect(screen.getByRole('button', { name: 'Yes, it’s the same member' })).toHaveAccessibleDescription(
      'The member is renamed Ona Sala Prat and gets the details from the file. Empty cells erase nothing.'
    )
  })

  it('keeps the plain hint for "Yes" when the names are the same', async () => {
    renderSheet(item({ member: { ...item().member, name: 'Ona', surname: 'Sala' } }))
    await screen.findByRole('radio', { name: /Anna Vidal/ })

    expect(screen.getByRole('button', { name: 'Yes, it’s the same member' })).toHaveAccessibleDescription(
      'The file’s values replace theirs. Empty cells erase nothing.'
    )
  })

  it('says what "No" does: the file joins the list as a new member', async () => {
    renderSheet()
    await screen.findByRole('radio', { name: /Anna Vidal/ })

    expect(screen.getByRole('button', { name: 'No, they are two different members' })).toHaveAccessibleDescription(
      'Ona Sala Prat joins your list as a new member, with the details from the file.'
    )
  })

  it('puts "Don’t import it" and "I’ll look later" under the answers, in the body and not in a footer', async () => {
    renderSheet()
    await screen.findByRole('radio', { name: /Anna Vidal/ })
    const answer = screen.getByRole('button', { name: 'No, they are two different members' })
    const drop = screen.getByRole('button', { name: 'Don’t import it' })

    expect(answer.compareDocumentPosition(drop) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(drop.closest('.chakra-drawer__body')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'I’ll look later' }).closest('.chakra-drawer__body')).not.toBeNull()
  })
})

describe('ReviewSheet names on Yes', () => {
  it('gives no rename hint when the file’s blank surname keeps the list’s', async () => {
    renderSheet(item({ member: { ...item().member, name: 'Ona', surname: '' } }))
    await screen.findByRole('radio', { name: /Anna Vidal/ })

    expect(screen.getByRole('button', { name: 'Yes, it’s the same member' })).toHaveAccessibleDescription(
      'The file’s values replace theirs. Empty cells erase nothing.'
    )
  })

  it('asks whether it is the same member when a match has no member left to name', () => {
    renderSheet(item({ reason: 'multipleMatches', candidates: [] }))

    expect(screen.getByRole('heading', { name: 'Is this the same member?' })).toBeInTheDocument()
  })

  it('shows a birth date that is no real date as typed', async () => {
    renderSheet(item({ member: { ...item().member, birthDate: '1990-13-45' } }))
    await screen.findByRole('radio', { name: /Anna Vidal/ })

    expect(within(rowOf('Birth date')).getByText('1990-13-45')).toBeInTheDocument()
  })
})
