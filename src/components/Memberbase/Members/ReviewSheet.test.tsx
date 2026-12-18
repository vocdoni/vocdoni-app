import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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

const rowOf = (label: string) => screen.getByRole('rowheader', { name: label }).closest('tr') as HTMLElement

beforeEach(() => {
  mocks.resolve.mockReset().mockImplementation((_vars, options) => options.onSuccess({ id: 'r1' }))
  mocks.drop.mockReset().mockImplementation((_vars, options) => options.onSuccess({ count: 1 }))
  mocks.toast.mockReset()
  mocks.invalidate.mockClear()
})

describe('ReviewSheet compare', () => {
  it('marks each compared field Same or Different in words, and phone as not comparable', async () => {
    renderSheet()
    await screen.findByRole('radio', { name: /Anna Vidal/ })

    expect(within(rowOf('Last name')).getByText('Different')).toBeInTheDocument()
    expect(within(rowOf('Member number')).getByText('Same')).toBeInTheDocument()
    // Emails match regardless of case
    expect(within(rowOf('Email')).getByText('Same')).toBeInTheDocument()
    expect(within(rowOf('Phone')).getByText("Can't be compared")).toBeInTheDocument()
  })

  it('names the file and its row, and the reason in words', async () => {
    renderSheet()
    await screen.findByRole('radio', { name: /Anna Vidal/ })

    expect(screen.getByText('From socis.xlsx, row 14')).toBeInTheDocument()
    expect(screen.getByText('Matches more than one member in your list')).toBeInTheDocument()
  })

  it('compares the first candidate, and switches to another one picked from the list', async () => {
    const user = userEvent.setup()
    renderSheet()

    expect(within(rowOf('Last name')).getByText('Sala')).toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: /Anna Vidal/ }))

    expect(within(rowOf('Last name')).getByText('Vidal')).toBeInTheDocument()
    expect(within(rowOf('Member number')).getByText('0044')).toBeInTheDocument()
  })

  it('offers no candidate radio list with a single candidate', () => {
    renderSheet(item({ candidates: [item().candidates[0]] }))

    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
  })

  it('leaves only "No, add them as a new member" when there is no candidate', () => {
    renderSheet(item({ candidates: [] }))

    expect(screen.queryByRole('button', { name: "Yes, it's the same member" })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'No, add them as a new member' })).toBeEnabled()
  })
})

describe('ReviewSheet answers', () => {
  it('"Yes" resolves the item as an update of the member picked, then moves on', async () => {
    const user = userEvent.setup()
    const { onAnswered } = renderSheet()

    await user.click(screen.getByRole('radio', { name: /Anna Vidal/ }))
    await user.click(screen.getByRole('button', { name: "Yes, it's the same member" }))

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

    await user.click(screen.getByRole('button', { name: 'No, add them as a new member' }))

    expect(mocks.resolve).toHaveBeenCalledWith({ itemId: 'r1', resolution: { action: 'create' } }, expect.anything())
    expect(onAnswered).toHaveBeenCalledWith('r1')
  })

  it('"Don\'t import it" drops the one item, with no confirmation, then moves on', async () => {
    const user = userEvent.setup()
    const { onAnswered } = renderSheet()

    await user.click(screen.getByRole('button', { name: "Don't import it" }))

    expect(mocks.drop).toHaveBeenCalledWith({ ids: ['r1'] }, expect.anything())
    expect(onAnswered).toHaveBeenCalledWith('r1')
  })

  it('"I\'ll look later" closes the sheet and answers nothing', async () => {
    const user = userEvent.setup()
    const { onClose, onAnswered } = renderSheet()

    await user.click(screen.getByRole('button', { name: "I'll look later" }))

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

    await user.click(screen.getByRole('button', { name: 'No, add them as a new member' }))

    expect(onClose).toHaveBeenCalled()
    expect(onAnswered).not.toHaveBeenCalled()
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Someone already answered this one.' }))
    expect(mocks.invalidate).toHaveBeenCalled()
  })

  it('a resolve with errors still moves on, and says what was not saved in a warning', async () => {
    const user = userEvent.setup()
    mocks.resolve.mockImplementation((_vars, options) =>
      options.onSuccess({ id: 'r1', errors: ['the census could not take Ona Sala'] })
    )
    const { onClose, onAnswered } = renderSheet()

    await user.click(screen.getByRole('button', { name: 'No, add them as a new member' }))

    // The server has resolved the item already, so it is not kept on screen
    expect(onAnswered).toHaveBeenCalledWith('r1')
    expect(onClose).not.toHaveBeenCalled()
    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'warning',
        title: 'Ona Sala Prat was added as a new member. Some of it was not saved: the census could not take Ona Sala',
      })
    )
  })

  it('never prints a stored phone: only that there is one', async () => {
    renderSheet()
    await screen.findByRole('radio', { name: /Anna Vidal/ })

    expect(document.body.textContent).not.toContain('600999888')
    expect(document.body.textContent).not.toContain('600111222')
    expect(within(rowOf('Phone')).getByText("Can't be compared")).toBeInTheDocument()
  })

  it('compares names without their accents, and other fields as before', async () => {
    renderSheet(
      item({
        member: member({ name: 'Núria', surname: 'Ferrér', memberNumber: '0012' }),
        candidates: [member({ id: 'm1', name: 'Nuria', surname: 'Ferrer', memberNumber: '0012' })],
      })
    )

    expect(within(rowOf('First name')).getByText('Same')).toBeInTheDocument()
    expect(within(rowOf('Last name')).getByText('Same')).toBeInTheDocument()
  })
})
