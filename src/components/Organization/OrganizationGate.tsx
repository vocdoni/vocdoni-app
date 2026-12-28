import { useOrganization } from '@vocdoni/react-components'
import { PropsWithChildren } from 'react'
import { useAuth } from '~components/Auth/useAuth'
import { OrganizationsUnavailablePage } from '~components/Organization/OrganizationsUnavailable'
import { OrgMFARequired } from '~components/Organization/OrgMFARequired'
import { PageSkeleton } from '~components/ui/PageSkeleton'
import { useProfile } from '~queries/account'
import { sameAddress } from '~utils/address'

/**
 * Guards dashboard page content until the active organization has loaded. Pages read
 * `organization` during render; it is null until the org request answers or after the
 * cache is cleared on an org switch.
 */
export const OrganizationGate = ({ children, allowMFABlocked }: PropsWithChildren<{ allowMFABlocked?: boolean }>) => {
  const { currentAddress, addresses } = useAuth()
  const { organization, error, fetch } = useOrganization()
  const { data: profile } = useProfile()
  const membership = profile?.organizations?.find((org) => sameAddress(org.organization.address, currentAddress))

  // The account page stays open, so a member can set up the second factor the organization asks for.
  if (membership?.mfaBlocked && !allowMFABlocked) return <OrgMFARequired kind={membership.mfaBlocked} />

  // No currentAddress can mean "no orgs" (pass through) or "selection not applied yet"
  // (addresses exist but effect hasn't run). Only pass through in the first case.
  if ((!currentAddress && !addresses.length) || organization) return <>{children}</>
  if (error) return <OrganizationsUnavailablePage onRetry={() => fetch()} />
  // The same placeholder as the rest of the first load, so the page does not swap loaders
  return <PageSkeleton />
}
