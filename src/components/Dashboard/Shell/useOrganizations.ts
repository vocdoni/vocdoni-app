import { useAuth } from '~components/Auth/useAuth'
import { type Organization, useProfile } from '~src/queries/account'
import { sameAddress } from '~utils/address'
import { useOrganizationNames } from './useOrganizationNames'

export type ListedOrganization = {
  address: string
  /** The address until the name is known. */
  name: string
  logo?: string
  isIntegrator: boolean
  isCurrent: boolean
  organization: Organization
}

export type Organizations = {
  organizations: ListedOrganization[]
  current?: ListedOrganization
  /** False inside an integrator organization, which creates its client organizations in its own portal. */
  canCreate: boolean
}

const useMemberships = () => {
  const { data: profile } = useProfile()
  const { currentAddress } = useAuth()
  const isSelected = (address: string) => !!currentAddress && sameAddress(address, currentAddress)
  return { memberships: profile?.organizations ?? [], isSelected }
}

/** The person's membership of the selected organization. Unlike `useOrganizations`, it reads no organization's name. */
export const useCurrentMembership = () => {
  const { memberships, isSelected } = useMemberships()
  return memberships.find(({ organization }) => isSelected(organization.address))
}

/** The organizations the person can switch between, as the session sees them. */
export const useOrganizations = (): Organizations => {
  const { memberships, isSelected } = useMemberships()
  // Managed organizations belong to an integrator's set and are reached from its Managed organizations page
  const listed = memberships.filter(({ organization }) => !organization.managedBy)
  const { data: names = {}, logos } = useOrganizationNames(listed.map(({ organization }) => organization.address))

  const organizations = listed.map(({ organization, isIntegrator }) => ({
    address: organization.address,
    name: names[organization.address] || organization.address,
    logo: logos[organization.address],
    isIntegrator: !!isIntegrator,
    isCurrent: isSelected(organization.address),
    organization,
  }))

  return {
    organizations,
    current: organizations.find(({ isCurrent }) => isCurrent),
    canCreate: !memberships.some((m) => m.isIntegrator && isSelected(m.organization.address)),
  }
}
