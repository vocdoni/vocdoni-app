import { QueryClient } from '@tanstack/react-query'
import { VocdoniApiError } from '@vocdoni/api-client'
import { ApiError, UnauthorizedApiError } from '~components/Auth/api'

const getHttpStatus = (error: unknown): number | undefined => {
  if (error instanceof VocdoniApiError) return error.status
  if (error instanceof ApiError) return error.response?.status
  return undefined
}

const isNonRetryableClientError = (error: unknown): boolean => {
  if (error instanceof UnauthorizedApiError) return true
  const status = getHttpStatus(error)
  return status !== undefined && status >= 400 && status < 500 && status !== 408 && status !== 429
}

export const createAppQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        retry: (failureCount, error) => {
          if (isNonRetryableClientError(error)) return false
          return failureCount < 3
        },
        refetchOnWindowFocus: false,
        // A revisited screen renders from cache and refreshes in the background. Reads that must be
        // current on mount (balances, payments, jobs) opt out with their own `staleTime: 0`.
        staleTime: 30_000,
      },
    },
  })
