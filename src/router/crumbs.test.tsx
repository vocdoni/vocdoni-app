import { createTestMemoryRouter, render, screen, TestRouterProvider, within } from '~src/test-utils'
import { crumb, RouteBreadcrumb } from './crumbs'

const renderRoutes = (url: string, routes: Parameters<typeof createTestMemoryRouter>[0]) =>
  render(<TestRouterProvider router={createTestMemoryRouter(routes, { initialEntries: [url] })} />)

describe('RouteBreadcrumb', () => {
  it('shows the trail of the nested routes, the last route as the current page', () => {
    renderRoutes('/admin/memberbase/import', [
      {
        handle: crumb(() => 'Members', '/admin/memberbase/members/1'),
        children: [
          {
            path: '/admin/memberbase/import',
            handle: crumb(() => 'Add members'),
            element: <RouteBreadcrumb />,
          },
        ],
      },
    ])

    const nav = screen.getByRole('navigation', { name: 'Breadcrumb' })
    expect(within(nav).getByRole('link', { name: 'Members' })).toHaveAttribute('href', '/admin/memberbase/members/1')
    expect(within(nav).getByText('Add members')).toHaveAttribute('aria-current', 'page')
  })

  it('shows no trail for a route with one crumb', () => {
    renderRoutes('/admin/processes', [
      {
        path: '/admin/processes',
        handle: crumb(() => 'Processes'),
        element: <RouteBreadcrumb />,
      },
    ])

    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  })
})
