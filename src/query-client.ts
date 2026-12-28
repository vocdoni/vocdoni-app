import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query'
import { apiErrorDetails, ErrorCode, isClientError } from '~components/Auth/api'
import { QueryKeys } from '~queries/keys'

export const createAppQueryClient = () => {
  // An organization that starts requiring a second factor answers 40196/40197: the profile then marks it blocked.
  const onError = (error: unknown) => {
    const code = apiErrorDetails(error)?.code
    if (code === ErrorCode.OrgRequiresMFAEnroll || code === ErrorCode.OrgRequiresMFAStepUp) {
      client.invalidateQueries({ queryKey: QueryKeys.profile })
    }
  }
  const client = new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      queries: {
        retry: (failureCount, error) => failureCount < 3 && !isClientError(error),
        refetchOnWindowFocus: false,
        // A revisited screen renders from cache and refreshes in the background. Reads that must be
        // current on mount (balances, payments, jobs) opt out with their own `staleTime: 0`.
        staleTime: 30_000,
      },
    },
  })
  return client
}
