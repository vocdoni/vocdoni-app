import {
  hashKey,
  QueryClientContext,
  QueryKey,
  UndefinedInitialDataOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { useContext, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { api, ApiEndpoints, ApiError, getApiErrorMessage, UnauthorizedApiError } from '~components/Auth/api'
import { useAuth } from '~components/Auth/useAuth'
import { useToast } from '~components/Toast'
import { QueryKeys } from './keys'

export interface Organization {
  address: string
  type: string
  size: number
  color: string
  logo: string
  subdomain: string
  timezone: string
  active: boolean
  parent?: any
  // Integrator org that manages this one, when it was created through the integrator portal.
  // Present only for managed orgs (regular orgs omit it), so we can hide them from org pickers.
  managedBy?: string
}

export interface UserRole {
  role: string
  // The integrator flag lives on the membership, not the organization: /users/me returns it at
  // organizations[].isIntegrator (alongside `role`), not on the nested organization object.
  isIntegrator?: boolean
  organization: Organization
}

export interface User {
  id: string
  email: string
  firstName: string
  lastName: string
  organizations: Array<UserRole>
  providers: string[]
  hasPassword: boolean
}

export interface UpdateProfileParams {
  firstName: string
  lastName: string
}

export interface AuthResponse {
  token: string
  expirity: string
}

const CONNECTION_ISSUE_HTTP_STATUSES = new Set([502, 503, 504])
const PROFILE_RETRY_INTERVAL_MS = 5_000
const PROFILE_QUERY_HASH = hashKey(QueryKeys.profile)

export const isConnectionIssue = (error: unknown): boolean => {
  if (error instanceof ApiError) {
    // Missing response (network/transport failure) or transient gateway errors (502/503/504).
    // Client errors (404, 401, etc.) and application 500s mean the server answered.
    return !error.response || CONNECTION_ISSUE_HTTP_STATUSES.has(error.response.status)
  }

  // Native fetch errors (TypeError) don't include a response when the network is down
  if (error instanceof Error && !(error as { response?: unknown }).response) {
    return true
  }

  return false
}

interface ProfileConnectionMonitorCallbacks {
  recordFailure: () => void
  recordSuccess: () => void
}

/**
 * Single top-level observer for the profile query cache entry.
 * Tracks connectivity failures (network errors and 502/503/504) and runs at most
 * one 5s retry loop regardless of how many components call `useProfile()`.
 */
export const useProfileConnectionMonitor = ({ recordFailure, recordSuccess }: ProfileConnectionMonitorCallbacks) => {
  const queryClient = useContext(QueryClientContext)
  const retryIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    if (!queryClient) return

    const stopPolling = () => {
      if (retryIntervalRef.current) {
        clearInterval(retryIntervalRef.current)
        retryIntervalRef.current = null
      }
    }

    const startPolling = () => {
      if (retryIntervalRef.current) return
      retryIntervalRef.current = setInterval(() => {
        if (queryClient.isFetching({ queryKey: QueryKeys.profile }) === 0) {
          void queryClient.refetchQueries({ queryKey: QueryKeys.profile, type: 'active' })
        }
      }, PROFILE_RETRY_INTERVAL_MS)
    }

    const handleProfileState = (status: string, error: unknown) => {
      if (status === 'error') {
        if (isConnectionIssue(error)) {
          recordFailure()
          startPolling()
        } else {
          // Not a connection problem: mark connection as healthy and stop retrying
          recordSuccess()
          stopPolling()
        }
      } else if (status === 'success') {
        recordSuccess()
        stopPolling()
      }
    }

    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      if (event.query.queryHash !== PROFILE_QUERY_HASH) return

      if (event.type === 'removed') {
        stopPolling()
        return
      }

      if (event.type === 'observerRemoved' || event.type === 'observerOptionsUpdated') {
        if (!event.query.isActive()) {
          stopPolling()
        }
        return
      }

      if (event.type === 'updated' && (event.action.type === 'error' || event.action.type === 'success')) {
        handleProfileState(event.query.state.status, event.query.state.error)
      }
    })

    const existing = queryClient.getQueryCache().find({ queryKey: QueryKeys.profile })
    if (existing && existing.isActive()) {
      handleProfileState(existing.state.status, existing.state.error)
    }

    return () => {
      unsubscribe()
      stopPolling()
    }
  }, [queryClient, recordFailure, recordSuccess])
}

export const useProfile = (
  options?: Omit<UndefinedInitialDataOptions<User, Error, User, QueryKey>, 'queryKey' | 'queryFn'>
) => {
  const { bearedFetch } = useAuth()

  return useQuery<User, Error, User, QueryKey>({
    ...options,
    queryKey: QueryKeys.profile,
    refetchOnWindowFocus: false,
    queryFn: () => bearedFetch<User>(ApiEndpoints.Me),
    // Use default retry (3 attempts) so query can fail and enter error state
    retry: (_failureCount, error) => {
      // Don't retry auth errors - those won't fix themselves
      if (error instanceof UnauthorizedApiError) return false
      // Allow up to 3 retries for other errors, then fail
      return _failureCount < 3
    },
  })
}

export const useUpdateProfile = () => {
  const { bearedFetch } = useAuth()
  const queryClient = useQueryClient()

  return useMutation<AuthResponse, Error, UpdateProfileParams>({
    mutationFn: (body) =>
      bearedFetch<AuthResponse>(ApiEndpoints.Me, {
        method: 'PUT',
        body,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QueryKeys.profile })
    },
  })
}

type InviteAcceptRequestBody = {
  code: string
  user: {
    firstName: string
    lastName: string
    password: string
  }
}

export const useSignupFromInvite = (address: string) => {
  const toast = useToast()
  const { t } = useTranslation()

  return useMutation<AuthResponse, Error, InviteAcceptRequestBody>({
    mutationFn: (body) =>
      api<AuthResponse>(ApiEndpoints.InviteAccept.replace('{address}', address), {
        method: 'POST',
        body,
      }),
    // Surface invite-signup failures the same way the regular register mutation
    // does (see useAuthProvider); otherwise the error is silently swallowed.
    onError: (error) => {
      toast({
        type: 'error',
        title: t('registration_failed', { defaultValue: 'Registration failed' }),
        description: getApiErrorMessage(error),
      })
    },
  })
}
