import { useContext, useEffect } from 'react'
import { isRouteErrorResponse, useLocation, useNavigate, useRouteError } from 'react-router'
import { useAuth } from '~components/Auth/useAuth'
import { DashboardContents } from '~components/Dashboard/Contents'
import { ErrorFallback, type ErrorFallbackProps } from '~components/Layout/ErrorBoundary'
import { DashboardLayoutContext } from '~elements/DashboardLayoutContext'
import { Routes } from '~src/router/routes'
import { isPublicPageNotFoundError } from '~src/ssr/public-pages'
import { capturePosthogException } from '~utils/analytics'
import { getNotFoundReturnPath, NotFoundView } from './NotFound'

export type ErrorViewProps = ErrorFallbackProps & {
  isNotFound?: boolean
}

// SaaS 404/400 responses, archive VochainNotFoundError and router 404s all mean "not found".
const isNotFoundError = (error: unknown) =>
  isPublicPageNotFoundError(error) || (isRouteErrorResponse(error) && error.status === 404)

export const ErrorView = ({ isNotFound = false, onReturnHome, returnHomeHref, returnTo = 'home' }: ErrorViewProps) => {
  if (isNotFound) {
    return <NotFoundView onReturnHome={onReturnHome} returnHomeHref={returnHomeHref} />
  }

  return <ErrorFallback onReturnHome={onReturnHome} returnHomeHref={returnHomeHref} returnTo={returnTo} />
}

// A route's errorElement catches render errors before `window.onerror`, so PostHog's automatic
// exception capture never sees them. Each error object is reported once, however many times its
// error element mounts (StrictMode, nested routes sharing it).
const reportedErrors = new WeakSet<object>()

const reportRouteError = (error: unknown, route: string) => {
  if (isNotFoundError(error)) return
  if (typeof error === 'object' && error !== null) {
    if (reportedErrors.has(error)) return
    reportedErrors.add(error)
  }
  capturePosthogException(error, { route })
}

const Error = () => {
  const error = useRouteError()
  const navigate = useNavigate()
  const { isAuthenticated } = useAuth()
  const { pathname } = useLocation()
  const inDashboard = useContext(DashboardLayoutContext) !== undefined

  useEffect(() => {
    reportRouteError(error, pathname)
    // Only a new error is worth reporting, not a path change while it is shown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error])

  const returnPath = getNotFoundReturnPath({ isAuthenticated, pathname })

  const isNotFound = isNotFoundError(error)

  const view = (
    <ErrorView
      isNotFound={isNotFound}
      returnTo={returnPath === Routes.dashboard.base ? 'dashboard' : 'home'}
      // Home is the admin sign-in: only someone signed in gets sent there after a crash
      onReturnHome={isNotFound || isAuthenticated ? () => navigate(returnPath) : undefined}
    />
  )

  // A dashboard page's error renders inside the shell, so it takes the shell's page container.
  return inDashboard ? <DashboardContents>{view}</DashboardContents> : view
}

export default Error
