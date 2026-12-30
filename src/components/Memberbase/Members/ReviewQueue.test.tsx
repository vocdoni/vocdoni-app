import type { ReactNode } from 'react'
import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError, ErrorCode } from '~components/Auth/api'
import { createTestMemoryRouter, render, TestRouterProvider } from '~src/test-utils'
import type { ReviewQueueItem } from '~src/queries/member-imports'
import type { MemberMatchReason } from '~src/queries/member-imports'
import { MEMBERS_PAGE_SIZE, type Member } from '~src/queries/members'
import { Routes } from '~routes'
import { membersImportPath } from '../membersHandoff'
import { ReviewQueue } from './ReviewQueue'

const hoisted = vi.hoisted(() => ({
  queue: { data: undefined as unknown, isLoading: false, error: null as Error | null },
  queueCalls: [] as unknown[],
  resolve: vi.fn(),
  drop: vi.fn(),
  toast: vi.fn(),
  invalidate: vi.fn(() => Promise.resolve([])),
}))

vi.mock('react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router')>()),
  useOutletContext: () => ({ debouncedSearch: '' }),
}))

vi.mock('~components/ui/useTableAsCards', () => ({ useTableAsCards: () => false }))

// The setup stubs useRoutedPagination, so the real footer renders nothing; these tests only check the range it is given
vi.mock('~components/Pagination/PaginatedTableFooter', () => ({
  default: ({ summary }: { summary?: ReactNode }) => <div>{summary}</div>,
}))

vi.mock('~components/Pricing/useBuyRoomAction', () => ({ useBuyRoomAction: () => () => undefined }))

vi.mock('~components/Toast', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~components/Toast')>()),
  useToast: () => hoisted.toast,
}))

vi.mock('~src/queries/member-imports', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/member-imports')>()
  return {
    ...actual,
    useReviewQueue: (params: unknown) => {
      hoisted.queueCalls.push(params)
      return hoisted.queue
    },
    useResolveReviewItem: () => ({ mutate: hoisted.resolve, isPending: false, variables: undefined }),
    useImportRecord: () => ({ data: undefined }),
    useDropReviewItems: () => ({ mutate: hoisted.drop, isPending: false }),
  }
})

vi.mock('~src/queries/members', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/members')>()
  return { ...actual, useInvalidateMembers: () => hoisted.invalidate }
})

// The view header's census and labels are not under test
vi.mock('~src/queries/groups', () => ({ useAllGroups: () => ({ data: undefined }) }))
vi.mock('~src/queries/labels', () => ({ useLabels: () => ({ data: undefined }) }))
vi.mock('~components/Memberbase/Members/useNavigateToVote', () => ({ useNavigateToVote: () => vi.fn() }))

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

const queued = (id: string, reason: MemberMatchReason, row: number, name: string, surname: string) =>
  ({
    id,
    reason,
    createdAt: '2026-12-01T10:00:00Z',
    source: { importId: 'i1', name: 'socis.xlsx', row },
    member: member({ memberNumber: `00${row}`, name, surname }),
    candidates: [member({ id: `${id}-m`, name, surname: 'Old', memberNumber: '0001' })],
  }) as ReviewQueueItem

const setQueue = (items: ReviewQueueItem[], totalItems = items.length) => {
  hoisted.queue.data = {
    items,
    pagination: { totalItems, currentPage: 1, lastPage: 1, previousPage: null, nextPage: null },
  }
}

const renderQueue = () => {
  const router = createTestMemoryRouter([{ path: '*', element: <ReviewQueue /> }], {
    initialEntries: ['/admin/memberbase/members/1?view=review'],
  })
  render(<TestRouterProvider router={router} />)
}

// A refetch re-renders the view with the data the test has set; the same router state is kept
const refetchLands = (router: ReturnType<typeof createTestMemoryRouter>) =>
  act(() => router.navigate(router.state.location.pathname + router.state.location.search, { replace: true }))

const rowOf = (name: string) => screen.getByRole('cell', { name: new RegExp(name) }).closest('tr') as HTMLElement

beforeEach(() => {
  hoisted.queue.isLoading = false
  hoisted.queue.error = null
  hoisted.resolve.mockReset().mockImplementation((_vars, options) => options.onSuccess({ id: 'x' }))
  hoisted.drop.mockReset()
  hoisted.toast.mockReset()
  hoisted.invalidate.mockClear()
})

describe('ReviewQueue rows', () => {
  it('lists each member with its number, what to check, and the file it came from', () => {
    setQueue([queued('r1', 'multipleMatches', 14, 'Ona', 'Sala Prat')])
    renderQueue()

    expect(screen.getByRole('heading', { name: 'To review' })).toBeInTheDocument()
    expect(screen.getByText('1 member')).toBeInTheDocument()
    const row = rowOf('Ona Sala Prat')
    expect(within(row).getByText('0014')).toBeInTheDocument()
    expect(within(row).getByText('Matches more than one member of your list')).toBeInTheDocument()
    expect(within(row).getByRole('link', { name: 'Import of 12/1' })).toHaveAttribute('href', membersImportPath('i1'))
    expect(within(row).queryByText(/row 14/i)).not.toBeInTheDocument()
    expect(within(row).getByRole('button', { name: 'Review Ona Sala Prat' })).toBeInTheDocument()
  })

  it('names only the position in the import when the import has no file name', () => {
    setQueue([{ ...queued('r1', 'multipleMatches', 3, 'Ona', 'Sala'), source: { row: 3 } }])
    renderQueue()

    const row = rowOf('Ona Sala')
    expect(within(row).getByText('Member 3 of the import')).toBeInTheDocument()
    expect(within(row).queryByText(/^,/)).not.toBeInTheDocument()
  })

  it.each([
    ['multipleMatches', 'Matches more than one member of your list'],
    ['nameMismatch', 'Has the same email as member 0001'],
    ['nameMatch', 'You already have a Biel Old, member 0001'],
    ['identifierConflict', 'Matches Biel Old, who has member number 0001'],
    ['duplicateInFile', 'Repeats another row of the file'],
    ['censusConflict', 'Would be a second voter of a census'],
  ] as const)('says in words what %s asks to check', (reason, words) => {
    setQueue([queued('r1', reason, 2, 'Biel', 'Tarrés')])
    renderQueue()

    expect(within(rowOf('Biel Tarrés')).getByText(words)).toBeInTheDocument()
  })

  it('says what a number or ID clash matches, with the number of the member in the list', () => {
    setQueue([
      {
        ...queued('r1', 'identifierConflict', 61, 'Marc', 'Serra'),
        candidates: [member({ id: 'r1-m', name: 'Marc', surname: 'Serra', memberNumber: '0058' })],
      },
    ])
    renderQueue()

    const row = screen.getByRole('cell', { name: 'Marc Serra' }).closest('tr') as HTMLElement
    expect(within(row).getByText('Matches Marc Serra, who has member number 0058')).toBeInTheDocument()
  })

  it('names the columns by what they hold, never "Member"', () => {
    setQueue([queued('r1', 'multipleMatches', 14, 'Ona', 'Sala Prat')])
    renderQueue()

    expect(screen.getByRole('columnheader', { name: 'Name and surname' })).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Member' })).not.toBeInTheDocument()
  })

  it('says nothing is left to review once the queue is empty, and links back to all members', () => {
    setQueue([], 0)
    renderQueue()

    expect(screen.getByText('Nothing left to review')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to “All members”' })).toBeInTheDocument()
    expect(screen.queryByText(/None of these changes your list/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Review/ })).not.toBeInTheDocument()
  })
})

describe('ReviewQueue retention', () => {
  it('says the rows left unreviewed are dropped after 30 days', () => {
    setQueue([queued('r1', 'nameMatch', 2, 'Biel', 'Tarrés')])
    renderQueue()

    expect(
      screen.getByText(
        'None of these changes your list until you say what to do. Rows you leave unreviewed are dropped 30 days after their import.'
      )
    ).toBeInTheDocument()
  })
})

describe('ReviewQueue import filter', () => {
  it('asks the queue only for the rows of the import in the URL', () => {
    hoisted.queueCalls.length = 0
    setQueue([queued('r1', 'nameMatch', 2, 'Biel', 'Tarrés')])
    const router = createTestMemoryRouter([{ path: '*', element: <ReviewQueue /> }], {
      initialEntries: ['/admin/memberbase/members/1?view=review&import=imp1'],
    })
    render(<TestRouterProvider router={router} />)

    // The view's own query: the header's count asks for one row of the same import
    expect(hoisted.queueCalls).toContainEqual(expect.objectContaining({ importId: 'imp1', limit: MEMBERS_PAGE_SIZE }))
  })
})

describe('ReviewQueue answers that a refetch already dropped', () => {
  it('opens the first row still listed when the answered row left the queue before its answer landed', async () => {
    const user = userEvent.setup()
    setQueue([queued('r1', 'nameMatch', 2, 'Biel', 'Tarrés'), queued('r2', 'nameMatch', 5, 'Carla', 'Balcells')])
    const router = createTestMemoryRouter([{ path: '*', element: <ReviewQueue /> }], {
      initialEntries: ['/admin/memberbase/members/1?view=review'],
    })
    render(<TestRouterProvider router={router} />)

    // The answer to Biel stays pending while a refetch drops Biel from the queue
    let answerB: { onSuccess: (result: { id: string }) => void } | undefined
    hoisted.resolve.mockImplementationOnce((_vars, options) => {
      answerB = options
    })
    await user.click(screen.getByRole('button', { name: 'Review Biel Tarrés' }))
    await user.click(screen.getByRole('button', { name: 'No, they are two different members' }))
    setQueue([queued('r2', 'nameMatch', 5, 'Carla', 'Balcells')])
    await refetchLands(router)
    // The sheet of a row that left the list closes on its own before the answer lands
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Biel Tarrés' })).not.toBeInTheDocument())

    await act(async () => answerB?.onSuccess({ id: 'x' }))

    expect(await screen.findByRole('dialog', { name: 'Carla Balcells' })).toBeInTheDocument()
  })
  it('does not open the next row when the user closed the sheet and a refetch then dropped the answered row', async () => {
    const user = userEvent.setup()
    setQueue([queued('r1', 'nameMatch', 2, 'Biel', 'Tarrés'), queued('r2', 'nameMatch', 5, 'Carla', 'Balcells')])
    const router = createTestMemoryRouter([{ path: '*', element: <ReviewQueue /> }], {
      initialEntries: ['/admin/memberbase/members/1?view=review'],
    })
    render(<TestRouterProvider router={router} />)

    let answerB: { onSuccess: (result: { id: string }) => void } | undefined
    hoisted.resolve.mockImplementationOnce((_vars, options) => {
      answerB = options
    })
    await user.click(screen.getByRole('button', { name: 'Review Biel Tarrés' }))
    await user.click(screen.getByRole('button', { name: 'No, they are two different members' }))
    await user.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    setQueue([queued('r2', 'nameMatch', 5, 'Carla', 'Balcells')])
    await refetchLands(router)

    await act(async () => answerB?.onSuccess({ id: 'x' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('keeps the sheet of another row open when an answer for an earlier row lands after a refetch dropped it', async () => {
    const user = userEvent.setup()
    setQueue([
      queued('r1', 'nameMatch', 2, 'Biel', 'Tarrés'),
      queued('r3', 'nameMatch', 7, 'Dani', 'Ferrer'),
      queued('r2', 'nameMatch', 5, 'Carla', 'Balcells'),
    ])
    const router = createTestMemoryRouter([{ path: '*', element: <ReviewQueue /> }], {
      initialEntries: ['/admin/memberbase/members/1?view=review'],
    })
    render(<TestRouterProvider router={router} />)

    let answerB: { onSuccess: (result: { id: string }) => void } | undefined
    hoisted.resolve.mockImplementationOnce((_vars, options) => {
      answerB = options
    })
    await user.click(screen.getByRole('button', { name: 'Review Biel Tarrés' }))
    await user.click(screen.getByRole('button', { name: 'No, they are two different members' }))
    await user.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Review Carla Balcells' }))
    expect(await screen.findByRole('dialog', { name: 'Carla Balcells' })).toBeInTheDocument()
    setQueue([queued('r3', 'nameMatch', 7, 'Dani', 'Ferrer'), queued('r2', 'nameMatch', 5, 'Carla', 'Balcells')])
    await refetchLands(router)

    await act(async () => answerB?.onSuccess({ id: 'x' }))

    expect(await screen.findByRole('dialog', { name: 'Carla Balcells' })).toBeInTheDocument()
  })
})

describe('ReviewQueue pages', () => {
  it('moves to the last page when answers empty the page it is on', () => {
    hoisted.queue.data = {
      items: [],
      pagination: { totalItems: 3, currentPage: 2, lastPage: 1, previousPage: 1, nextPage: null },
    }
    const router = createTestMemoryRouter([{ path: Routes.dashboard.memberbase.members, element: <ReviewQueue /> }], {
      initialEntries: ['/admin/memberbase/members/2?view=review'],
    })
    render(<TestRouterProvider router={router} />)

    expect(router.state.location.pathname).toBe('/admin/memberbase/members/1')
    expect(router.state.location.search).toBe('?view=review')
    expect(router.state.historyAction).toBe('REPLACE')
  })

  it('keeps the page size when it moves to the last page', () => {
    hoisted.queue.data = {
      items: [],
      pagination: { totalItems: 41, currentPage: 5, lastPage: 4, previousPage: 4, nextPage: null },
    }
    const router = createTestMemoryRouter([{ path: Routes.dashboard.memberbase.members, element: <ReviewQueue /> }], {
      initialEntries: ['/admin/memberbase/members/5?view=review&limit=10'],
    })
    render(<TestRouterProvider router={router} />)

    expect(router.state.location.pathname).toBe('/admin/memberbase/members/4')
    expect(router.state.location.search).toBe('?view=review&limit=10')
  })
})

describe('ReviewQueue sheet flow', () => {
  it('opens the sheet on the row chosen, and moves to the next row once it is answered', async () => {
    const user = userEvent.setup()
    setQueue([queued('r1', 'nameMatch', 2, 'Biel', 'Tarrés'), queued('r2', 'duplicateInFile', 5, 'Carla', 'Balcells')])
    renderQueue()

    await user.click(screen.getByRole('button', { name: 'Review Biel Tarrés' }))
    expect(screen.getByRole('dialog', { name: 'Biel Tarrés' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'No, they are two different members' }))

    expect(hoisted.resolve).toHaveBeenCalledWith({ itemId: 'r1', resolution: { action: 'create' } }, expect.anything())
    expect(screen.getByRole('dialog', { name: 'Carla Balcells' })).toBeInTheDocument()
  })

  it('closes the sheet after the last row is answered', async () => {
    const user = userEvent.setup()
    setQueue([queued('r1', 'nameMatch', 2, 'Biel', 'Tarrés')])
    renderQueue()

    await user.click(screen.getByRole('button', { name: 'Review Biel Tarrés' }))
    await user.click(screen.getByRole('button', { name: 'No, they are two different members' }))

    expect(screen.queryByRole('dialog', { name: 'Biel Tarrés' })).not.toBeInTheDocument()
  })

  it('drops a row from the sheet and moves to the next one', async () => {
    const user = userEvent.setup()
    hoisted.drop.mockImplementation((_vars, options) => options.onSuccess({ count: 1 }))
    setQueue([queued('r1', 'nameMatch', 2, 'Biel', 'Tarrés'), queued('r2', 'duplicateInFile', 5, 'Carla', 'Balcells')])
    renderQueue()

    await user.click(screen.getByRole('button', { name: 'Review Biel Tarrés' }))
    await user.click(screen.getByRole('button', { name: 'Don’t import it' }))

    expect(hoisted.drop).toHaveBeenCalledWith({ ids: ['r1'] }, expect.anything())
    expect(screen.getByRole('dialog', { name: 'Carla Balcells' })).toBeInTheDocument()
  })

  it('closes the sheet when the row was answered elsewhere (40191)', async () => {
    const user = userEvent.setup()
    hoisted.resolve.mockImplementation((_vars, options) =>
      options.onError(new ApiError({ error: 'not found', code: ErrorCode.ReviewItemNotFound }))
    )
    setQueue([queued('r1', 'nameMatch', 2, 'Biel', 'Tarrés'), queued('r2', 'duplicateInFile', 5, 'Carla', 'Balcells')])
    renderQueue()

    await user.click(screen.getByRole('button', { name: 'Review Biel Tarrés' }))
    await user.click(screen.getByRole('button', { name: 'No, they are two different members' }))

    expect(screen.queryByRole('dialog', { name: 'Biel Tarrés' })).not.toBeInTheDocument()
    expect(hoisted.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Someone already reviewed this one.' }))
    expect(hoisted.invalidate).toHaveBeenCalled()
  })
})

describe('ReviewQueue answers before the refetch lands', () => {
  it('keeps focus on the heading when the only row on the page is answered', async () => {
    const user = userEvent.setup()
    setQueue([queued('r1', 'nameMatch', 2, 'Biel', 'Tarrés')])
    const router = createTestMemoryRouter([{ path: '*', element: <ReviewQueue /> }], {
      initialEntries: ['/admin/memberbase/members/1?view=review'],
    })
    render(<TestRouterProvider router={router} />)

    await user.click(screen.getByRole('button', { name: 'Review Biel Tarrés' }))
    await user.click(screen.getByRole('button', { name: 'No, they are two different members' }))

    const heading = screen.getByRole('heading', { name: 'To review' })
    await waitFor(() => expect(heading).toHaveFocus())

    setQueue([], 0)
    await refetchLands(router)
    expect(heading).toHaveFocus()
  })

  it('does not reopen a row answered while the queue still lists it', async () => {
    const user = userEvent.setup()
    setQueue([queued('r1', 'nameMatch', 2, 'Biel', 'Tarrés'), queued('r2', 'nameMatch', 5, 'Carla', 'Balcells')])
    renderQueue()

    await user.click(screen.getByRole('button', { name: 'Review Biel Tarrés' }))
    await user.click(screen.getByRole('button', { name: 'No, they are two different members' }))
    expect(screen.getByRole('dialog', { name: 'Carla Balcells' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'No, they are two different members' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.queryByRole('dialog', { name: 'Biel Tarrés' })).not.toBeInTheDocument()
    expect(screen.queryByRole('cell', { name: /Biel Tarrés/ })).not.toBeInTheDocument()
  })
})

describe('ReviewQueue counts what is left', () => {
  it('shows the empty state once the only row is answered, before the refetch lands', async () => {
    const user = userEvent.setup()
    setQueue([queued('r1', 'nameMatch', 2, 'Biel', 'Tarrés')])
    renderQueue()

    await user.click(screen.getByRole('button', { name: 'Review Biel Tarrés' }))
    await user.click(screen.getByRole('button', { name: 'No, they are two different members' }))

    expect(screen.getByText('Nothing left to review')).toBeInTheDocument()
    expect(screen.queryByText('1 member')).not.toBeInTheDocument()
  })

  it('opens the next row that the refetch brings in while an answer is pending', async () => {
    const user = userEvent.setup()
    setQueue([queued('r1', 'nameMatch', 2, 'Biel', 'Tarrés'), queued('r2', 'nameMatch', 5, 'Carla', 'Balcells')])
    const router = createTestMemoryRouter([{ path: '*', element: <ReviewQueue /> }], {
      initialEntries: ['/admin/memberbase/members/1?view=review'],
    })
    render(<TestRouterProvider router={router} />)

    await user.click(screen.getByRole('button', { name: 'Review Biel Tarrés' }))
    await user.click(screen.getByRole('button', { name: 'No, they are two different members' }))

    // B's answer stays pending while the refetch brings in C
    let answerB: { onSuccess: (result: { id: string }) => void } | undefined
    hoisted.resolve.mockImplementationOnce((_vars, options) => {
      answerB = options
    })
    await user.click(screen.getByRole('button', { name: 'No, they are two different members' }))
    setQueue([queued('r2', 'nameMatch', 5, 'Carla', 'Balcells'), queued('r3', 'nameMatch', 7, 'Dani', 'Puig')])
    await refetchLands(router)

    await act(async () => answerB?.onSuccess({ id: 'x' }))

    expect(screen.getByRole('dialog', { name: 'Dani Puig' })).toBeInTheDocument()
  })
})

describe('ReviewQueue footer range', () => {
  it('counts the range from the rows still shown when an answered row is still on the page', async () => {
    const user = userEvent.setup()
    // Two pages of 40 rows
    hoisted.queue.data = {
      items: [
        queued('r1', 'nameMatch', 2, 'Biel', 'Tarrés'),
        queued('r2', 'nameMatch', 3, 'Anna', 'Vidal'),
        queued('r3', 'nameMatch', 4, 'Ona', 'Sala'),
      ],
      pagination: { totalItems: 40, currentPage: 1, lastPage: 2, previousPage: null, nextPage: 2 },
    }
    renderQueue()

    await user.click(screen.getByRole('button', { name: 'Review Biel Tarrés' }))
    await user.click(screen.getByRole('button', { name: 'No, they are two different members' }))

    expect(screen.getByText('1–2 of 39')).toBeInTheDocument()
  })

  it('prints no range when no row is left on the page', async () => {
    const user = userEvent.setup()
    hoisted.queue.data = {
      items: [queued('r1', 'nameMatch', 2, 'Biel', 'Tarrés')],
      pagination: { totalItems: 2, currentPage: 1, lastPage: 2, previousPage: null, nextPage: 2 },
    }
    renderQueue()

    await user.click(screen.getByRole('button', { name: 'Review Biel Tarrés' }))
    await user.click(screen.getByRole('button', { name: 'No, they are two different members' }))

    expect(screen.queryByText(/^\d+–\d+ of \d+$/)).not.toBeInTheDocument()
  })
})

describe('ReviewQueue answers that land after the sheet closed', () => {
  it('does not reopen the sheet on the next row when the answer lands after the sheet was closed', async () => {
    const user = userEvent.setup()
    setQueue([queued('r1', 'nameMatch', 2, 'Biel', 'Tarrés'), queued('r2', 'nameMatch', 5, 'Carla', 'Balcells')])
    renderQueue()

    let answerB: { onSuccess: (result: { id: string }) => void } | undefined
    hoisted.resolve.mockImplementationOnce((_vars, options) => {
      answerB = options
    })
    await user.click(screen.getByRole('button', { name: 'Review Biel Tarrés' }))
    await user.click(screen.getByRole('button', { name: 'No, they are two different members' }))
    await user.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    await act(async () => answerB?.onSuccess({ id: 'x' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
