import { RoutePrefetchProvider } from '~src/router/route-prefetch'
import { fireEvent, render, screen, TestMemoryRouter } from '~src/test-utils'
import { VoteIcon } from '~theme/icons'
import { NavList } from './NavList'

const entries = [{ id: 'votes', label: 'Votes', icon: VoteIcon, to: '/admin/processes' }]

describe('NavList', () => {
  it.each([false, true])('starts loading the section code on hover and focus (collapsed: %s)', (collapsed) => {
    const sectionCode = vi.fn(async () => ({ Component: () => null }))
    render(
      <TestMemoryRouter>
        <RoutePrefetchProvider routes={[{ path: '/admin/processes', lazy: sectionCode }]}>
          <NavList entries={entries} collapsed={collapsed} />
        </RoutePrefetchProvider>
      </TestMemoryRouter>
    )

    fireEvent.mouseEnter(screen.getByRole('link', { name: 'Votes' }))
    expect(sectionCode).toHaveBeenCalledTimes(1)

    fireEvent.focus(screen.getByRole('link', { name: 'Votes' }))
    expect(sectionCode).toHaveBeenCalledTimes(2)
  })
})
