import { lazy, Suspense } from 'react'
import { useData } from 'vike-react/useData'
import { usePageContext } from 'vike-react/usePageContext'
import { PageLoader } from '~components/ui/Loader'
import PublicOrganizationView from '~elements/organization/PublicPage'
import PublicLayout from '~elements/PublicLayout'
import { getPublicLanguageLinksFromMeta } from '~src/pages/shared/publicPageData'
import { usePreferredPublicLanguageRedirect } from '~src/pages/shared/publicPageRedirect'
import { AppProviders } from '~src/AppProviders'
import type { PublicOrganizationPageData } from '~src/ssr/public-pages'

const ArchiveOrganizationView = lazy(() => import('~components/Organization/Archive/View'))

export default function PublicOrganizationPage() {
  const data = useData<PublicOrganizationPageData>()
  const pageContext = usePageContext()
  const pathname = pageContext.urlPathname

  usePreferredPublicLanguageRedirect({
    pathname,
  })

  return (
    <AppProviders language={data.meta.language} followSystem>
      <PublicLayout
        pathname={pathname}
        publicLanguageLinks={getPublicLanguageLinksFromMeta(data.meta)}
        enableChat={false}
      >
        {data.era === 'archive' ? (
          <Suspense fallback={<PageLoader />}>
            <ArchiveOrganizationView
              organization={data.legacyOrganization}
              initialElectionsPage={data.legacyElectionsPage}
            />
          </Suspense>
        ) : (
          <PublicOrganizationView
            organization={data.organization}
            initialElectionsPage={data.electionsPage}
            fetchedAt={data.fetchedAt}
          />
        )}
      </PublicLayout>
    </AppProviders>
  )
}
