import { useEffect, useMemo, useRef } from 'react'
import { flushSync } from 'react-dom'
import { createBrowserRouter, type RouteObject, RouterProvider, type RouterProviderProps } from 'react-router'
import Error from '~elements/Error'
import { RoutePrefetchProvider } from './route-prefetch'
import { useAuthRoutes, useCreateOrganizationRoutes } from './routes/auth'
import { useDashboardRoutes } from './routes/dashboard'
import { useIntegratorsAuthRoutes, useIntegratorsRoutes } from './routes/integrators'
import { useHomeRoute } from './routes/home'
import { useRootRoutes } from './routes/root'

// A crash in a tree with no errorElement of its own would show React Router's raw error screen.
const withErrorElement = (route: RouteObject): RouteObject =>
  route.errorElement ? route : { ...route, errorElement: <Error /> }

// What the `react-router/dom` RouterProvider would pre-bind (it wants a void-returning
// signature, hence the wrapper). We pass it ourselves and import everything from the main
// entry because loading both entries resolves them to different builds (ESM vs CJS) under
// vitest — two module instances whose React contexts don't match, so every router hook
// under the provider throws.
const reactDomFlushSync: RouterProviderProps['flushSync'] = (fn) => {
  flushSync(fn)
}

export const RoutesProvider = ({ basename }: { basename?: string }) => {
  const home = useHomeRoute()
  const root = useRootRoutes()
  const auth = useAuthRoutes()
  const dashboard = useDashboardRoutes()
  const integrators = useIntegratorsRoutes()
  const integratorsAuth = useIntegratorsAuthRoutes()
  const createOrganizationRoute = useCreateOrganizationRoutes()

  const resolvedBasename = basename ?? import.meta.env.BASE_URL

  // Create the router once. RouterProvider seeds its rendered location from
  // `useState(router.state)` — from the FIRST router only — and afterwards updates it
  // solely from whichever router is currently subscribed. Each router also owns its own
  // history instance, so one router's pushState never reaches another. Recreating it per
  // render therefore left any `navigate` captured before the re-render pushing to a
  // router nobody listens to: the URL changed, the page didn't (#1746).
  //
  // Capturing the route objects once is safe because no loader depends on anything that
  // changes: `client` and `queryClient` are stable for the app's lifetime, and everything
  // else a loader reads comes from the URL. Data keyed by session state (the elections
  // list, which used to close over `currentAddress`) is fetched with useQuery instead.
  const router = useMemo(
    // Creating it also starts the matched routes' `lazy` page code, alongside the session
    // requests, instead of when the auth guards above the page finally render it.
    () =>
      createBrowserRouter(
        [home, root, auth, dashboard, integrators, integratorsAuth, createOrganizationRoute].map(withErrorElement),
        { basename: resolvedBasename }
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [resolvedBasename]
  )

  // Dispose the router we just replaced — a language switch is the only thing that
  // replaces one — so its popstate/pagehide listeners go away with it.
  //
  // Deliberately not an unmount cleanup: React can run an effect's cleanup and then re-run
  // the effect on the same component instance, and vike-react wraps every page in
  // StrictMode, which does exactly that on mount. useMemo keeps the same router across it,
  // so disposing there would abort the in-flight initial navigation (dispose() aborts the
  // pending navigation controller) and hand the second mount a dead router that never
  // initializes — a blank page on every route with a loader.
  const previousRouter = useRef(router)
  useEffect(() => {
    if (previousRouter.current === router) return
    previousRouter.current.dispose()
    previousRouter.current = router
  }, [router])

  // Key by basename so a language switch — the only time the basename changes — remounts
  // the router to adopt the new prefix, since RouterProvider keeps the first router's
  // state and won't re-init from a changed `router` prop.
  return (
    <RoutePrefetchProvider routes={router.routes as RouteObject[]}>
      <RouterProvider key={resolvedBasename} router={router} flushSync={reactDomFlushSync} />
    </RoutePrefetchProvider>
  )
}
