import { OrganizationProvider } from '@vocdoni/react-components'
import type { PropsWithChildren } from 'react'
import { useAuth } from '~components/Auth/useAuth'

/** The selected organization for the whole frame, navigation counts included. */
export const ShellOrganizationProvider = ({ children }: PropsWithChildren) => {
  const { currentAddress } = useAuth()
  return (
    // Only the id: useSaasAccount()'s organization is not a v2 Organization, so it must not seed the cache. And the
    // session's address, not the API's, which may differ in case: useSaasOrganization keys the same query by it.
    <OrganizationProvider id={currentAddress}>{children}</OrganizationProvider>
  )
}
