import { useQueries } from '@tanstack/react-query'
import { organizationQueryKeys } from '@vocdoni/react-providers'
import { useCallback } from 'react'
import { useApiClient } from '~src/providers/ApiClientProvider'

/**
 * Display names (the address when unreadable) and logos of organizations, one query each under the app's own
 * organization key, so a cached organization is reused and a fetched one is reused in turn.
 */
export const useOrganizationNames = (addresses: string[]) => {
  const { client } = useApiClient()
  const signature = addresses.join(',')

  // Stable between renders for the same addresses, so `combine` is not re-run on every one of them
  // and the `names` object keeps its identity while nothing changed.
  const combine = useCallback(
    (results: { data?: { name?: { default?: string }; logo?: { default?: string } }; isPending: boolean }[]) => {
      const names: Record<string, string> = {}
      const logos: Record<string, string> = {}
      results.forEach((result, index) => {
        const address = addresses[index]
        const logo = result.data?.logo?.default
        if (!result.isPending) names[address] = result.data?.name?.default || address
        if (logo) logos[address] = logo
      })
      return { data: names, logos, isPending: results.some((result) => result.isPending) }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [signature]
  )

  return useQueries({
    queries: addresses.map((address) => ({
      queryKey: organizationQueryKeys.organization(address),
      queryFn: () => client.organizations.get(address),
      // A name only needs to exist: never refetch an organization the dashboard already holds from here
      staleTime: Infinity,
    })),
    combine,
  })
}
