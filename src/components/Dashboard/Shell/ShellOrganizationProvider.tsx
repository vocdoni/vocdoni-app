import { OrganizationProvider } from '@vocdoni/react-components'
import type { PropsWithChildren } from 'react'
import { useAuth } from '~components/Auth/useAuth'

/** The selected organization for the whole frame, navigation counts included. */
export const ShellOrganizationProvider = ({ children }: PropsWithChildren) => {
  const { currentAddress } = useAuth()
  return (
    // Only the id: useSaasAccount()'s organization is the app's `.account`-nested adapter
    // shape, not a v2 Organization, so it must not seed the provider cache.
    //
    // The id is the session address rather than useSaasAccount()'s (which prefers the
    // API-reported one): both this provider and useSaasOrganization key their query by
    // address, so feeding them the same value is what keeps them on a single cache entry
    // even when the API echoes the address back in a different case.
    <OrganizationProvider id={currentAddress}>{children}</OrganizationProvider>
  )
}
