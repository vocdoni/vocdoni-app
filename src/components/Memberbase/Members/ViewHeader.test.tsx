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

const renderHeader = (search: string) => {
  const router = createTestMemoryRouter([{ path: '*', element: <ViewHeader>{null}</ViewHeader> }], {
    initialEntries: [`/admin/memberbase/members/1${search}`],
  })
  render(<TestRouterProvider router={router} />)
  return router
}

describe('ViewHeader titles', () => {
  it('titles the import filter, with a way back to all members that drops only the import', async () => {
    const user = userEvent.setup()
    const router = renderHeader('?import=imp1&labels=l1')

    expect(screen.getByRole('heading', { name: 'Members added by an import' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Show all members' }))

    expect(router.state.location.search).toBe('?labels=l1')
  })

  it('titles the review queue, with no vote to create from it', () => {
    renderHeader('?view=review')

    expect(screen.getByRole('heading', { name: 'To review' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Create a vote/ })).not.toBeInTheDocument()
  })
})
