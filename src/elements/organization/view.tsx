import type { Organization } from '@vocdoni/api-types'
import { lazy, Suspense } from 'react'
import { useLoaderData } from 'react-router'
import { PageLoader } from '~components/ui/Loader'
import type { LegacyElectionsPage, LegacyOrganization } from '~src/legacy/vochain-archive'
import PublicOrganizationPage from './PublicPage'

const ArchiveOrganizationView = lazy(() => import('~components/Organization/Archive/View'))

type OrganizationRouteData =
  | { era: 'saas'; organization: Organization }
  | { era: 'archive'; legacyOrganization: LegacyOrganization; legacyElectionsPage: LegacyElectionsPage }

const OrganizationView = () => {
  const data = useLoaderData() as OrganizationRouteData

  if (data.era === 'archive') {
    return (
      <Suspense fallback={<PageLoader />}>
        <ArchiveOrganizationView
          organization={data.legacyOrganization}
          initialElectionsPage={data.legacyElectionsPage}
        />
      </Suspense>
    )
  }

  return <PublicOrganizationPage organization={data.organization} />
}

export default OrganizationView
