import { render } from '@testing-library/react'

const dispose = vi.fn()
let created = 0
const createBrowserRouter = vi.fn(() => ({ id: `router-${++created}`, dispose }))

vi.mock('react-router', () => ({
  createBrowserRouter,
  RouterProvider: ({ router }: { router: { id: string } }) => <div data-testid='router-provider'>{router.id}</div>,
}))

const prefetchProviderRoutes = vi.fn()
vi.mock('./route-prefetch', () => ({
  RoutePrefetchProvider: ({ routes, children }: { routes?: unknown; children: React.ReactNode }) => {
    prefetchProviderRoutes(routes)
    return children
  },
}))

// The real one loads the auth and dashboard modules, which these tests do not need.
vi.mock('~elements/Error', () => ({ default: () => null }))

vi.mock('./routes/auth', () => ({
  useAuthRoutes: () => ({ path: '/account' }),
  useCreateOrganizationRoutes: () => ({ path: '/account/create-organization' }),
}))

vi.mock('./routes/dashboard', () => ({
  useDashboardRoutes: () => ({ path: '/admin' }),
}))

vi.mock('./routes/home', () => ({
  useHomeRoute: () => ({ path: '/' }),
}))

vi.mock('./routes/root', () => ({
  useRootRoutes: () => ({ path: '/' }),
}))

vi.mock('./routes/integrators', () => ({
  useIntegratorsRoutes: () => ({ path: '/integrators' }),
  useIntegratorsAuthRoutes: () => ({ path: '/integrators/signin' }),
}))

describe('RoutesProvider', () => {
  beforeEach(() => {
    createBrowserRouter.mockClear()
    dispose.mockClear()
    created = 0
  })

  it('passes the provided basename to the browser router', async () => {
    const { RoutesProvider } = await import('./Router')

    render(<RoutesProvider basename='/en' />)

    expect(createBrowserRouter).toHaveBeenCalledWith(expect.any(Array), expect.objectContaining({ basename: '/en' }))
  })

  it('gives every route tree our crash screen, home and public ones included', async () => {
    const { RoutesProvider } = await import('./Router')

    render(<RoutesProvider basename='/en' />)

    const [routes] = createBrowserRouter.mock.calls[0] as unknown as [{ path: string; errorElement?: unknown }[]]
    expect(routes.filter((route) => !route.errorElement)).toEqual([])
  })

  it('hands the router routes to the prefetch provider', async () => {
    const routes = [{ path: '/admin' }]
    createBrowserRouter.mockImplementationOnce(() => ({ id: 'router-routes', dispose, routes }) as never)
    const { RoutesProvider } = await import('./Router')

    render(<RoutesProvider basename='/en' />)

    expect(prefetchProviderRoutes).toHaveBeenLastCalledWith(routes)
  })

  it('recreates and disposes the router when the basename changes', async () => {
    const { RoutesProvider } = await import('./Router')

    const { rerender } = render(<RoutesProvider basename='/en' />)
    expect(dispose).not.toHaveBeenCalled()

    rerender(<RoutesProvider basename='/es' />)

    expect(createBrowserRouter).toHaveBeenCalledTimes(2)
    expect(createBrowserRouter).toHaveBeenLastCalledWith(
      expect.any(Array),
      expect.objectContaining({ basename: '/es' })
    )
    // The superseded router owns popstate/pagehide listeners only dispose() releases.
    expect(dispose).toHaveBeenCalledTimes(1)
  })
})
