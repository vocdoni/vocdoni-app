import { usePageContext } from 'vike-react/usePageContext'
import { ErrorView } from '~elements/Error'
import PublicLayout from '~elements/PublicLayout'
import { AppProviders } from '~src/AppProviders'

const ErrorPage = () => {
  const pageContext = usePageContext()
  const statusCode = pageContext.abortStatusCode || 500
  const pathname = pageContext.urlPathname || '/'
  const language = pageContext.routeParams.lang
  const returnHomeHref = language ? `/${language}` : '/'

  return (
    <AppProviders language={language} followSystem>
      <PublicLayout pathname={pathname}>
        {/* Only public pages render on the server, so a failure there offers visitors just a reload */}
        {statusCode === 404 ? <ErrorView isNotFound returnHomeHref={returnHomeHref} /> : <ErrorView />}
      </PublicLayout>
    </AppProviders>
  )
}

export default ErrorPage
