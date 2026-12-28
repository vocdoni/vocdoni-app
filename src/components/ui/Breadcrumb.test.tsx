import { createTestMemoryRouter, render, screen, TestRouterProvider, within } from '~src/test-utils'
import { Breadcrumb, type Crumb } from './Breadcrumb'

const renderTrail = (items: Crumb[]) => {
  const router = createTestMemoryRouter([{ path: '*', element: <Breadcrumb label='Trail' items={items} /> }], {
    initialEntries: ['/'],
  })
  return render(<TestRouterProvider router={router} />)
}

describe('Breadcrumb', () => {
  it('links the crumbs that have a path and marks the page itself as the current one', () => {
    renderTrail([{ label: 'Members', to: '/members' }, { label: 'Add members' }])

    const nav = screen.getByRole('navigation', { name: 'Trail' })
    expect(within(nav).getByRole('link', { name: 'Members' })).toHaveAttribute('href', '/members')

    const current = within(nav).getByText('Add members')
    expect(current).toHaveAttribute('aria-current', 'page')
    expect(within(nav).queryByRole('link', { name: 'Add members' })).not.toBeInTheDocument()
  })

  it('renders nothing when no crumb has a path', () => {
    renderTrail([{ label: 'Members' }])

    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  })

  it('renders a single linked crumb as the one link', () => {
    renderTrail([{ label: 'All members', to: '/members' }])

    expect(screen.getByRole('link', { name: 'All members' })).toHaveAttribute('href', '/members')
  })
})
