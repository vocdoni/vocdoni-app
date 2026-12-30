import { Button, Flex, Icon } from '@chakra-ui/react'
import { Component, type ErrorInfo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { PageSubtitle, PageTitle } from '~components/ui/PageTitle'
import { DashboardIcon, ErrorIcon, HomeIcon, RefreshIcon } from '~theme/icons'
import { capturePosthogException } from '~utils/analytics'

export type ErrorFallbackProps = {
  onReturnHome?: () => void
  returnHomeHref?: string
  /** Where the return button leads, which sets its label. */
  returnTo?: 'dashboard' | 'home'
}

/** Without a way back (`onReturnHome` or `returnHomeHref`) it only offers to reload, for voters and other visitors. */
export const ErrorFallback = ({ onReturnHome, returnHomeHref, returnTo = 'home' }: ErrorFallbackProps) => {
  const { t } = useTranslation()
  const canReturn = !!(onReturnHome || returnHomeHref)

  const returnContent =
    returnTo === 'dashboard' ? (
      <>
        <Icon as={DashboardIcon} />
        {t('error.go_to_dashboard', { defaultValue: 'Go to dashboard' })}
      </>
    ) : (
      <>
        <Icon as={HomeIcon} />
        {t('error.return_to_home')}
      </>
    )

  return (
    <Flex direction='column' align='center' justify='center' textAlign='center' gap='3' minH='[30vh]' px='4'>
      <Icon as={ErrorIcon} boxSize='icon.xl' color='fg.muted' />
      <PageTitle>{t('error.crash_title', { defaultValue: 'Something went wrong' })}</PageTitle>
      <PageSubtitle m='0' maxW='[45ch]'>
        {canReturn
          ? t('error.crash_description', { defaultValue: 'Reload the page or go back to the dashboard.' })
          : t('error.crash_description_reload', {
              defaultValue: 'Reload the page. If it happens again, try in a few minutes.',
            })}
      </PageSubtitle>

      <Flex gap='3' wrap='wrap' justify='center'>
        <Button variant={canReturn ? 'outline' : 'solid'} onClick={() => window.location.reload()}>
          <Icon as={RefreshIcon} />
          {t('error.reload', { defaultValue: 'Reload' })}
        </Button>
        {returnHomeHref && (
          <Button asChild>
            {/* A full page load: Vike's client routing would re-render into the tree that just crashed. */}
            <a href={returnHomeHref} data-vike='false'>
              {returnContent}
            </a>
          </Button>
        )}
        {!returnHomeHref && onReturnHome && <Button onClick={onReturnHome}>{returnContent}</Button>}
      </Flex>
    </Flex>
  )
}

type ErrorBoundaryProps = {
  children: ReactNode
  /** Rendered instead of `children` once they throw while rendering. Defaults to `ErrorFallback`. */
  fallback?: ReactNode
  /**
   * Once failed, the boundary retries its children whenever one of these changes (by `Object.is`),
   * so fresh data gets a chance to render instead of the fallback sticking for good.
   */
  resetKeys?: readonly unknown[]
}

type ErrorBoundaryState = {
  failed: boolean
}

/**
 * Contains a render error to the subtree that threw, so one bad item degrades on its own
 * instead of taking down the whole route through its `errorElement` (or the entire app when used
 * as the global boundary in `AppProviders`).
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { failed: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { failed: true }
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps, prevState: ErrorBoundaryState) {
    // Only reset a boundary that had already failed before this update: the render that fails is
    // also the one that may bring new keys, and resetting on it would just re-throw right away.
    if (!prevState.failed || !this.state.failed) return
    const prev = prevProps.resetKeys ?? []
    const next = this.props.resetKeys ?? []
    if (prev.length !== next.length || prev.some((key, index) => !Object.is(key, next[index]))) {
      this.setState({ failed: false })
    }
  }

  // A reset retries children that may well fail the same way again (e.g. on every 30s poll that
  // brings new data), so each boundary reports a given error once rather than on every retry.
  private reportedMessage: string | undefined

  componentDidCatch(error: Error, info: ErrorInfo) {
    const message = error instanceof Error ? error.message : String(error)
    if (message === this.reportedMessage) return
    this.reportedMessage = message
    // React already logs caught errors to the console; error tracking only hooks uncaught ones.
    capturePosthogException(error, { component_stack: info.componentStack })
  }

  render() {
    if (!this.state.failed) return this.props.children
    return this.props.fallback !== undefined ? this.props.fallback : <ErrorFallback returnHomeHref='/' />
  }
}
