import { QueryKey, UndefinedInitialDataOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api, ApiEndpoints, ApiError, getApiErrorMessage, isClientError } from '~components/Auth/api'
import { useAuth } from '~components/Auth/useAuth'
import { useConnectionToast } from '~components/Layout/ConnectionToast'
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
  mfaRequired?: boolean
  // Why this session cannot act on the organization until it proves a second factor.
  mfaBlocked?: OrgMFABlock
  organization: Organization
}

export type OrgMFABlock = 'enroll' | 'stepup'

export interface User {
  id: string
  email: string
  firstName: string
  lastName: string
  organizations: Array<UserRole>
  providers: string[]
  hasPassword: boolean
  // Absent while the server has no MFA configuration.
  mfa?: MFAStatus
}

export interface Passkey {
  id: string
  name: string
  createdAt: string
  // The zero time (year 1) when never used: Go's omitempty keeps zero structs.
  lastUsedAt?: string
}

export interface MFAStatus {
  totp: boolean
  // Paused after too many wrong codes; a passkey or recovery code sign-in turns it back on.
  totpDisabled: boolean
  passkeys: Passkey[]
  recoveryCodesLeft: number
}

export interface UpdateProfileParams {
  firstName: string
  lastName: string
}

export interface AuthResponse {
  token: string
  expirity: string
}

const CONNECTION_RETRY_MS = 5_000

// What a gateway answers when the server behind it is down or restarting
const GATEWAY_STATUSES = [502, 503, 504]

/** Whether the server could not be reached: no response at all, or only its gateway answered. */
const isConnectionIssue = (error: unknown): boolean => {
  if (error instanceof ApiError) return !error.response || GATEWAY_STATUSES.includes(error.response.status)
  // Native fetch errors (TypeError) carry no response when the network is down
  return error instanceof Error && !(error as { response?: unknown }).response
}

export const useProfile = (
  options?: Omit<UndefinedInitialDataOptions<User, Error, User, QueryKey>, 'queryKey' | 'queryFn'>
) => {
  const { bearedFetch } = useAuth()
  const { recordFailure, recordSuccess } = useConnectionToast()

  const query = useQuery<User, Error, User, QueryKey>({
    ...options,
    queryKey: QueryKeys.profile,
    refetchOnWindowFocus: false,
    queryFn: () => bearedFetch<User>(ApiEndpoints.Me),
    // Use default retry (3 attempts) so query can fail and enter error state
    retry: (_failureCount, error) => {
      // Don't retry a definitive answer - it won't change by itself
      if (isClientError(error)) return false
      // Allow up to 3 retries for other errors, then fail
      return _failureCount < 3
    },
    // Once those retries run out, keep asking while the server cannot be reached, so the app recovers by itself
    refetchInterval: ({ state }) =>
      state.status === 'error' && isConnectionIssue(state.error) ? CONNECTION_RETRY_MS : false,
  })

  const { isError, isSuccess, isPending, error } = query
  const [isUnreachable, setUnreachable] = useState(false)
  useEffect(() => {
    if (isError || isSuccess) setUnreachable(isError && isConnectionIssue(error))
    if (isError && isConnectionIssue(error)) recordFailure()
    // Any answer, even an error, means the server can be reached
    else if (isError || isSuccess) recordSuccess()
  }, [isError, isSuccess, error, recordFailure, recordSuccess])

  // A refetch without data goes back to pending. Keep reporting the error until the server answers, so the screens
  // that wait for the profile don't alternate with their loader on every retry.
  return isUnreachable && isPending ? { ...query, isLoading: false, isError: true } : query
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
