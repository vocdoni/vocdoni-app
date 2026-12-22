import { useData } from 'vike-react/useData'
import { usePageContext } from 'vike-react/usePageContext'
import PublicLayout from '~elements/PublicLayout'
import PublicProcessSummaryView from '~elements/processes/PublicSummary'
import { AppProviders } from '~src/AppProviders'
import { headerLogoFromBrand } from '~src/pages/shared/headerOrganizationLogo'
import { getPublicLanguageLinksFromMeta } from '~src/pages/shared/publicPageData'
import { usePreferredPublicLanguageRedirect } from '~src/pages/shared/publicPageRedirect'
import type { PublicProcessPageData } from '~src/ssr/public-pages'

export default function PublicProcessSummaryPage() {
  const data = useData<PublicProcessPageData>()
  const pageContext = usePageContext()
  const pathname = pageContext.urlPathname

  usePreferredPublicLanguageRedirect({
    pathname,
  })

  return (
    <AppProviders language={data.meta.language} followSystem primaryColor={data.brand?.color}>
      <PublicLayout
        pathname={pathname}
        publicLanguageLinks={getPublicLanguageLinksFromMeta(data.meta)}
        enableChat={false}
        showDashboardButton={false}
        shortDemoBanner
        organizationLogo={headerLogoFromBrand(data.brand)}
      >
        {data.era === 'archive' ? (
          <PublicProcessSummaryView
            id={data.id}
            legacyElection={data.legacyElection}
            legacyOrganization={data.legacyOrganization}
          />
        ) : (
          <PublicProcessSummaryView
            id={data.id}
            election={data.election}
            organization={data.organization}
            fetchedAt={data.fetchedAt}
          />
        )}
      </PublicLayout>
    </AppProviders>
  )
}
