import { useMutation, useQuery, useQueryClient, UseQueryOptions } from '@tanstack/react-query'
import { ApiEndpoints } from '~components/Auth/api'
import { useAuth } from '~components/Auth/useAuth'
import { QueryKeys } from '~src/queries/keys'
import type { PendingUser, UpdateRoleParams, User } from './types'

type UsersResponse = {
  users: User[]
}

type PendingUsersResponse = {
  pending: PendingUser[]
}

const useUsers = ({
  options,
}: {
  options?: Omit<UseQueryOptions<UsersResponse>, 'queryKey' | 'queryFn'>
} = {}) => {
  const { bearedFetch, currentAddress } = useAuth()
  return useQuery({
    queryKey: QueryKeys.organization.users(currentAddress),
    queryFn: () => bearedFetch<UsersResponse>(ApiEndpoints.OrganizationUsers.replace('{address}', currentAddress)),
    ...options,
    select: (data) => data.users,
  })
}

const usePendingUsers = ({
  options,
}: {
  options?: Omit<UseQueryOptions<PendingUsersResponse>, 'queryKey' | 'queryFn'>
} = {}) => {
  const { bearedFetch, currentAddress } = useAuth()
  return useQuery({
    queryKey: QueryKeys.organization.pendingUsers(currentAddress),
    queryFn: () =>
      bearedFetch<PendingUsersResponse>(ApiEndpoints.OrganizationPendingUsers.replace('{address}', currentAddress)),
    ...options,
    select: (data) => data.pending,
  })
}

export const useAllUsers = () => {
  const { data: usersData, isLoading: usersLoading, isError: isUsersError, error: usersError } = useUsers()

  const {
    data: pendingData,
    isLoading: pendingLoading,
    isError: pendingError,
    error: pendingFetchError,
  } = usePendingUsers()

  return {
    users: [...(usersData || []), ...(pendingData || [])],
    isLoading: usersLoading || pendingLoading,
    isError: isUsersError || pendingError,
    error: usersError || pendingFetchError,
  }
}

export const useUpdateRole = () => {
  const { bearedFetch, currentAddress } = useAuth()
  const client = useQueryClient()

  return useMutation<void, Error, UpdateRoleParams>({
    mutationFn: async ({ id, body }) =>
      await bearedFetch<void>(
        ApiEndpoints.OrganizationUser.replace('{address}', currentAddress).replace('{userId}', id),
        {
          method: 'PUT',
          body,
        }
      ),
    onSuccess: () => {
      client.invalidateQueries({
        queryKey: QueryKeys.organization.users(),
      })
    },
  })
}

export const useCancelInvitation = () => {
  const { bearedFetch, currentAddress } = useAuth()
  const client = useQueryClient()

  return useMutation<void, Error, string>({
    mutationFn: async (id) =>
      await bearedFetch<void>(
        ApiEndpoints.OrganizationPendingUser.replace('{address}', currentAddress).replace('{inviteId}', id),
        { method: 'DELETE' }
      ),
    onSuccess: () => {
      client.invalidateQueries({
        queryKey: QueryKeys.organization.pendingUsers(),
      })
    },
  })
}

export const useResendInvitationMutation = () => {
  const { bearedFetch, currentAddress } = useAuth()

  return useMutation<void, Error, string>({
    mutationFn: async (id) =>
      await bearedFetch<void>(
        ApiEndpoints.OrganizationPendingUser.replace('{address}', currentAddress).replace('{inviteId}', id),
        {
          method: 'PUT',
        }
      ),
  })
}
