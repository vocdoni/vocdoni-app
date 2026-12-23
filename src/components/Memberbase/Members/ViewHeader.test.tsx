import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createTestMemoryRouter, render, TestRouterProvider } from '~src/test-utils'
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
  data: undefined as { source?: { name: string }; added?: number } | undefined,
}))

vi.mock('~src/queries/member-imports', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~src/queries/member-imports')>()),
  useImportRecord: () => importRecord,
}))

const renderHeader = (search: string) => {
  const router = createTestMemoryRouter([{ path: '*', element: <ViewHeader>{null}</ViewHeader> }], {
    initialEntries: [`/admin/memberbase/members/1${search}`],
  })
  render(<TestRouterProvider router={router} />)
  return router
}

describe('ViewHeader titles', () => {
  it('keeps the import title when the record has no file name', () => {
    importRecord.data = {}
    renderHeader('?import=imp1')

    expect(screen.getByRole('heading', { name: 'Members added by an import' })).toBeInTheDocument()
  })

  it('titles the import filter with its file once the record loads, and a way back to all members', async () => {
    const user = userEvent.setup()
    importRecord.data = { source: { name: 'socis.xlsx' } }
    const router = renderHeader('?import=imp1&labels=l1')

    expect(screen.getByRole('heading', { name: 'Added by socis.xlsx' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Show all members' }))

    expect(router.state.location.search).toBe('?labels=l1')
  })

  it('titles an import that added no members with its file, and says so', () => {
    importRecord.data = { source: { name: 'socis.xlsx' }, added: 0 }
    renderHeader('?import=imp1')

    expect(screen.getByRole('heading', { name: 'socis.xlsx added no members' })).toBeInTheDocument()
  })

  it('keeps the import title while its record is not there', () => {
    importRecord.data = undefined
    renderHeader('?import=imp1')

    expect(screen.getByRole('heading', { name: 'Members added by an import' })).toBeInTheDocument()
  })

  it('titles the review queue, with no vote to create from it', () => {
    renderHeader('?view=review')

    expect(screen.getByRole('heading', { name: 'To review' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Create a vote/ })).not.toBeInTheDocument()
  })
})
