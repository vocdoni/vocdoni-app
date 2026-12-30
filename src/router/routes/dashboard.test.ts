import { type ComponentType, createElement, Fragment, type ReactElement } from 'react'
import type { LoaderFunction, LoaderFunctionArgs, RouteObject } from 'react-router'
import { render, renderHook } from '@testing-library/react'
import { Routes } from '.'
import { mockUseClient } from '~src/test-utils'
import { setReactProvidersMock } from '~src/test-utils-react-providers-mock'
import { shouldRevalidateDashboardProcess } from './dashboard'

const queryClient = vi.hoisted(() => ({
  // Runs the read, as the real one does on an empty cache
  ensureQueryData: vi.fn(({ queryFn }: { queryFn: () => unknown }) => queryFn()),
  fetchQuery: vi.fn(({ queryFn }: { queryFn: () => unknown }) => queryFn()),
  setQueryData: vi.fn(),
}))

vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => queryClient,
}))

const ProcessView = () => null
vi.mock('~elements/dashboard/processes/view', () => ({ default: ProcessView }))

const WalletPanel = vi.fn((_props: { processLinks?: boolean }) => null)
vi.mock('~components/Wallet/Wallet', () => ({ default: WalletPanel }))

// The page a route's `lazy` resolves to, rendered with whatever props the route fixes.
const lazyComponent = async (route: RouteObject | undefined) => {
  const lazy = route?.lazy as (() => Promise<{ Component: ComponentType }>) | undefined
  return (await lazy!()).Component
}

vi.mock('../SuspenseLoader', () => ({
  SuspenseLoader: ({ children }: { children: React.ReactNode }) => children ?? Fragment,
  Loading: () => null,
}))

const findRoute = (routes: RouteObject[] | undefined, path: string): RouteObject | undefined => {
  for (const route of routes ?? []) {
    if (route.path === path) return route
    const found = findRoute(route.children, path)
    if (found) return found
  }
}

describe('shouldRevalidateDashboardProcess', () => {
  it('does not revalidate when only switching between process tabs for the same id', () => {
    expect(
      shouldRevalidateDashboardProcess({
        currentParams: { id: '0xabc' },
        nextParams: { id: '0xabc' },
      })
    ).toBe(false)
  })

  it('revalidates when navigating to a different process id', () => {
    expect(
      shouldRevalidateDashboardProcess({
        currentParams: { id: '0xabc' },
        nextParams: { id: '0xdef' },
      })
    ).toBe(true)
  })
})

describe('dashboard process routes', () => {
  beforeEach(() => {
    setReactProvidersMock({
      useClient: () =>
        mockUseClient({
          client: { fetchElection: vi.fn() },
        }),
    })
  })

  it('renders the process view on the parent route so tab switches do not remount it', async () => {
    const { useDashboardRoutes } = await import('./dashboard')
    const { result } = renderHook(() => useDashboardRoutes())

    const processRoute = findRoute([result.current], Routes.dashboard.process)

    // The view sits on the parent and the tabs are its children, so switching between them keeps the
    // parent element (and its state) mounted.
    expect(await lazyComponent(processRoute)).toBe(ProcessView)
    expect(processRoute?.shouldRevalidate).toBe(shouldRevalidateDashboardProcess)
    expect(processRoute?.children?.map((child) => (child.index ? 'index' : child.path))).toEqual([
      'index',
      Routes.dashboard.processBallot,
    ])
  })

  it('redirects the retired Results tab to the vote summary', async () => {
    const { useDashboardRoutes } = await import('./dashboard')
    const { result } = renderHook(() => useDashboardRoutes())
    const route = findRoute([result.current], Routes.dashboard.processResults)!
    const response = (await (route.loader as LoaderFunction)({
      request: new Request('https://app.test/admin/process/0xabc/results'),
      params: { id: '0xabc' },
    } as unknown as LoaderFunctionArgs)) as Response

    expect(route.element).toBeUndefined()
    expect(response.status).toBe(302)
    expect(response.headers.get('Location')).toBe('/admin/process/0xabc')
  })

  it.each([
    ['', 'submitted'],
    ['?redirect_status=succeeded', 'submitted'],
    ['?redirect_status=failed', null],
  ])(
    "takes the return of the report's top-up to the vote summary, dropping a declined one (%s)",
    async (search, kept) => {
      sessionStorage.setItem('signed-certificate-pending:0xabc', 'submitted')
      const { useDashboardRoutes } = await import('./dashboard')
      const { result } = renderHook(() => useDashboardRoutes())
      const route = findRoute([result.current], Routes.dashboard.processReturn)!
      const response = (await (route.loader as LoaderFunction)({
        request: new Request('https://app.test/admin/process/0xabc/return/cs_123' + search),
        params: { id: '0xabc', sessionId: 'cs_123' },
      } as unknown as LoaderFunctionArgs)) as Response

      expect(response.headers.get('Location')).toBe('/admin/process/0xabc')
      expect(sessionStorage.getItem('signed-certificate-pending:0xabc')).toBe(kept)
    }
  )
})

describe('a draft opened at a vote address', () => {
  it('goes to the editor instead of being drawn as a running vote', async () => {
    const get = vi.fn().mockResolvedValue({ id: '0xdraft', published: false })
    vi.doMock('~src/providers/ApiClientProvider', () => ({ useApiClient: () => ({ client: { elections: { get } } }) }))
    vi.resetModules()
    const { useDashboardRoutes } = await import('./dashboard')
    const { Routes: routes } = await import('.')
    const { result } = renderHook(() => useDashboardRoutes())
    const route = findRoute([result.current], routes.dashboard.process)!
    const response = (await (route.loader as LoaderFunction)({
      request: new Request('https://app.test/admin/process/0xdraft'),
      params: { id: '0xdraft' },
    } as unknown as LoaderFunctionArgs)) as Response

    expect(get).toHaveBeenCalledWith('0xdraft')
    expect(response.status).toBe(302)
    expect(response.headers.get('Location')).toBe('/admin/processes/create?draftId=0xdraft')
    vi.doUnmock('~src/providers/ApiClientProvider')
    vi.resetModules()
  })

  it('reads a cached draft again before sending the vote to the editor, since it may have been published', async () => {
    const published = { id: '0xabc', published: true }
    queryClient.ensureQueryData.mockResolvedValueOnce({ id: '0xabc', published: false })
    queryClient.fetchQuery.mockResolvedValueOnce(published)
    vi.doMock('~src/providers/ApiClientProvider', () => ({
      useApiClient: () => ({ client: { elections: { get: vi.fn() } } }),
    }))
    vi.resetModules()
    const { useDashboardRoutes } = await import('./dashboard')
    const { Routes: routes } = await import('.')
    const { result } = renderHook(() => useDashboardRoutes())
    const route = findRoute([result.current], routes.dashboard.process)!
    const election = await (route.loader as LoaderFunction)({
      request: new Request('https://app.test/admin/process/0xabc'),
      params: { id: '0xabc' },
    } as unknown as LoaderFunctionArgs)

    expect(queryClient.fetchQuery).toHaveBeenCalledWith(expect.objectContaining({ staleTime: 0 }))
    expect(election).toEqual(published)
    vi.doUnmock('~src/providers/ApiClientProvider')
    vi.resetModules()
  })
})

describe('dashboard votes list routes', () => {
  beforeEach(() => {
    setReactProvidersMock({ useClient: () => mockUseClient({ client: {} }) })
  })

  const listRoutes = async () => {
    const { useDashboardRoutes } = await import('./dashboard')
    const { result } = renderHook(() => useDashboardRoutes())
    return findRoute([result.current], Routes.dashboard.processes.base)?.children ?? []
  }

  it('has an index plus one child per filter, none with a page of its own', async () => {
    const children = await listRoutes()
    const { all, live, paused, ready, drafts, closed, ended } = Routes.dashboard.processes

    expect(children.map((child) => (child.index ? 'index' : child.path))).toEqual([
      'index',
      all,
      live,
      paused,
      ready,
      drafts,
      closed,
      ended,
    ])
    for (const path of [all, live, paused, ready, drafts, closed]) {
      expect((findRoute(children, path)?.element as ReactElement).type).toBe(Fragment)
    }
  })

  it('redirects the retired ended tab to closed, keeping the page', async () => {
    const route = findRoute(await listRoutes(), Routes.dashboard.processes.ended)!
    const request = new Request('https://app.test/admin/processes/ended/2/RESULTS')
    const response = (await (route.loader as LoaderFunction)({
      request,
      params: { page: '2', status: 'RESULTS' },
    } as unknown as LoaderFunctionArgs)) as Response

    expect(response.status).toBe(302)
    expect(response.headers.get('Location')).toBe('/admin/processes/closed/2')
  })
})

describe('dashboard memberbase routes', () => {
  beforeEach(() => {
    setReactProvidersMock({ useClient: () => mockUseClient({ client: {} }) })
  })

  it.each([
    ['the retired groups page', Routes.dashboard.memberbase.groups],
    ['the censuses page', Routes.dashboard.memberbase.censuses],
  ])('redirects %s to the members list', async (_name, path) => {
    const { useDashboardRoutes } = await import('./dashboard')
    const { result } = renderHook(() => useDashboardRoutes())
    const children = findRoute([result.current], Routes.dashboard.memberbase.base)?.children
    const route = findRoute(children, path)!
    const response = (await (route.loader as LoaderFunction)({
      request: new Request(`https://app.test${path}`),
      params: {},
    } as unknown as LoaderFunctionArgs)) as Response

    expect(route.element).toBeUndefined()
    expect(response.status).toBe(302)
    expect(response.headers.get('Location')).toBe('/admin/memberbase/members/1')
  })
})

describe('admin settings billing routes', () => {
  beforeEach(() => {
    setReactProvidersMock({
      useClient: () => mockUseClient({ client: {} }),
    })
  })

  const settingsRoutes = async () => {
    const { useDashboardRoutes } = await import('./dashboard')
    const { result } = renderHook(() => useDashboardRoutes())
    return findRoute([result.current], Routes.dashboard.settings.base)?.children ?? []
  }

  const redirectOf = async (path: string, params: Record<string, string> = {}) => {
    const route = findRoute(await settingsRoutes(), path)!
    const request = new Request(`https://app.test${path}`)
    return (await (route.loader as LoaderFunction)({ request, params } as LoaderFunctionArgs)) as Response
  }

  it('renders billing, and its Stripe return, with the wallet panel', async () => {
    const routes = await settingsRoutes()

    for (const path of [Routes.dashboard.settings.billing, Routes.dashboard.settings.billingReturn]) {
      WalletPanel.mockClear()
      render(createElement(await lazyComponent(findRoute(routes, path))))
      expect(WalletPanel).toHaveBeenCalledWith({ processLinks: true }, undefined)
    }
    // The same component on both, so replacing the return URL does not remount the panel
    expect(await lazyComponent(findRoute(routes, Routes.dashboard.settings.billing))).toBe(
      await lazyComponent(findRoute(routes, Routes.dashboard.settings.billingReturn))
    )
  })

  it('redirects the retired subscription and wallet tabs to billing', async () => {
    for (const path of [Routes.dashboard.settings.legacySubscription, Routes.dashboard.settings.legacyWallet]) {
      const response = await redirectOf(path)

      expect(response.status).toBe(302)
      expect(response.headers.get('Location')).toBe(Routes.dashboard.settings.billing)
    }
  })

  // A top-up started on the old wallet tab still returns to the old path with its session id
  it('keeps the session id when a wallet return URL is redirected', async () => {
    const response = await redirectOf(Routes.dashboard.settings.legacyWalletReturn, { sessionId: 'cs_123' })

    expect(response.headers.get('Location')).toBe('/admin/settings/billing/return/cs_123')
  })
})
