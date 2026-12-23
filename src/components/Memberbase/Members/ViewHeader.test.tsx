import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createTestMemoryRouter, render, TestRouterProvider } from '~src/test-utils'
import { membersImportReviewPath, membersListPath, membersReviewPath } from '../membersHandoff'
import { ViewHeader } from './ViewHeader'

vi.mock('react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router')>()),
  useOutletContext: () => ({ debouncedSearch: '' }),
}))

vi.mock('~src/queries/groups', () => ({
  useAllGroups: () => ({ data: { censuses: [], autoGroup: { id: 'auto' } } }),
}))

vi.mock('~src/queries/labels', () => ({ useLabels: () => ({ data: undefined }) }))

vi.mock('./useNavigateToVote', () => ({ useNavigateToVote: () => vi.fn() }))

const importRecord = vi.hoisted(() => ({
  data: undefined as { source?: { name: string }; added?: number; review?: number; createdAt?: string } | undefined,
}))

// The rows of the import still in the review queue, live
const reviewQueue = vi.hoisted(() => ({ total: 0 }))

vi.mock('~src/queries/member-imports', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~src/queries/member-imports')>()),
  useImportRecord: () => importRecord,
  useReviewQueue: () => ({ data: { items: [], pagination: { totalItems: reviewQueue.total } } }),
}))

const renderHeader = (search: string) => {
  const router = createTestMemoryRouter([{ path: '*', element: <ViewHeader>{null}</ViewHeader> }], {
    initialEntries: [`/admin/memberbase/members/1${search}`],
  })
  render(<TestRouterProvider router={router} />)
  return router
}

describe('ViewHeader titles', () => {
  it('titles an import with its date, and names its file and time under the title', () => {
    importRecord.data = { source: { name: 'socis.xlsx' }, added: 3, review: 0, createdAt: '2026-12-15T12:00:00Z' }
    renderHeader('?import=imp1')

    expect(screen.getByRole('heading', { name: 'Import of December 15' })).toBeInTheDocument()
    expect(screen.getByText('socis.xlsx').closest('p')).toHaveTextContent('socis.xlsx · ')
    expect(screen.queryByText(/Added by/)).not.toBeInTheDocument()
  })

  it('links back to all members from an import, and drops the "Show all members" button', async () => {
    const user = userEvent.setup()
    importRecord.data = { source: { name: 'socis.xlsx' }, added: 3, review: 0, createdAt: '2026-12-15T12:00:00Z' }
    const router = renderHeader('?import=imp1&labels=l1')

    expect(screen.queryByRole('button', { name: 'Show all members' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'All members' }))

    expect(router.state.location.pathname).toBe(membersListPath)
    expect(router.state.location.search).toBe('')
  })

  it('ends the trail of an import with the import itself, as the current page', () => {
    importRecord.data = { source: { name: 'socis.xlsx' }, added: 3, review: 0, createdAt: '2026-12-15T12:00:00Z' }
    renderHeader('?import=imp1')

    const trail = screen.getByRole('navigation', { name: 'Breadcrumb' })
    expect(within(trail).getByText('Import of December 15')).toHaveAttribute('aria-current', 'page')
  })

  it('links the rows of an import still in the review queue to that queue, with the live count', () => {
    importRecord.data = { source: { name: 'socis.xlsx' }, added: 3, review: 3, createdAt: '2026-12-15T12:00:00Z' }
    reviewQueue.total = 8
    renderHeader('?import=imp1')

    expect(screen.getByRole('link', { name: '8 to review' })).toHaveAttribute('href', membersImportReviewPath('imp1'))
  })

  it('offers the whole queue on a queue filtered to an import, and not the import count', () => {
    importRecord.data = { source: { name: 'socis.xlsx' }, added: 3, review: 3, createdAt: '2026-12-15T12:00:00Z' }
    reviewQueue.total = 8
    renderHeader('?view=review&import=imp1')

    expect(screen.queryByRole('link', { name: '8 to review' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Show all to review' })).toHaveAttribute('href', membersReviewPath)
  })

  it('shows no review link once the import has nothing left in the queue', () => {
    importRecord.data = { source: { name: 'socis.xlsx' }, added: 3, review: 3, createdAt: '2026-12-15T12:00:00Z' }
    reviewQueue.total = 0
    renderHeader('?import=imp1')

    expect(screen.queryByRole('link', { name: /to review/ })).not.toBeInTheDocument()
  })

  it('says an import that added no members so, under its title', () => {
    importRecord.data = { source: { name: 'socis.xlsx' }, added: 0, review: 0, createdAt: '2026-12-15T12:00:00Z' }
    renderHeader('?import=imp1')

    expect(screen.getByRole('heading', { name: 'Import of December 15' })).toBeInTheDocument()
    expect(screen.getByText('This import added no members.')).toBeInTheDocument()
  })

  it('titles the import while its record is loading', () => {
    importRecord.data = undefined
    renderHeader('?import=imp1')

    expect(screen.getByRole('heading', { name: 'Import' })).toBeInTheDocument()
  })

  it('titles the review queue, with no vote to create from it', () => {
    renderHeader('?view=review')

    expect(screen.getByRole('heading', { name: 'To review' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Create a vote/ })).not.toBeInTheDocument()
  })
})
