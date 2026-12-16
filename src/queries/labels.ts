import { useMutation, useQuery } from '@tanstack/react-query'
import { useOrganization } from '@vocdoni/react-components'
import { ApiEndpoints } from '~components/Auth/api'
import { useAuth } from '~components/Auth/useAuth'
import { QueryKeys } from '~src/queries/keys'
import { normalizeLabelName } from '~components/Memberbase/labelName'
import { useInvalidateMembers } from '~src/queries/members'
import { requireOrganizationAddress } from '~utils/organization'

export type MemberLabel = {
  id: string
  name: string
  membersCount: number
  createdAt: string
  updatedAt: string
}

export type MemberLabels = {
  labels: MemberLabel[]
  // How many labels the organization can create
  max: number
}

export type DeleteMemberLabelResult = {
  removedFrom: number
}

export const useLabels = () => {
  const { bearedFetch } = useAuth()
  const { organization } = useOrganization()

  return useQuery<MemberLabels, Error>({
    queryKey: QueryKeys.organization.labels(organization?.address),
    enabled: !!organization?.address,
    // Other tabs and the import job change the counts too, so they are never served stale.
    staleTime: 0,
    refetchOnWindowFocus: false,
    queryFn: () =>
      bearedFetch<MemberLabels>(ApiEndpoints.OrganizationLabels.replace('{address}', organization?.address)),
  })
}

export const useCreateLabel = () => {
  const { bearedFetch } = useAuth()
  const { organization } = useOrganization()
  const invalidateMembers = useInvalidateMembers()

  return useMutation<MemberLabel, Error, string>({
    mutationFn: (name) =>
      bearedFetch<MemberLabel>(
        ApiEndpoints.OrganizationLabels.replace('{address}', requireOrganizationAddress(organization)),
        {
          method: 'POST',
          body: { name: normalizeLabelName(name) },
        }
      ),
    onSuccess: () => invalidateMembers(),
  })
}

export const useRenameLabel = () => {
  const { bearedFetch } = useAuth()
  const { organization } = useOrganization()
  const invalidateMembers = useInvalidateMembers()

  return useMutation<MemberLabel, Error, { id: string; name: string }>({
    mutationFn: ({ id, name }) =>
      bearedFetch<MemberLabel>(
        ApiEndpoints.OrganizationLabel.replace('{address}', requireOrganizationAddress(organization)).replace(
          '{labelId}',
          id
        ),
        { method: 'PUT', body: { name: normalizeLabelName(name) } }
      ),
    onSuccess: () => invalidateMembers(),
  })
}

// Takes the label off every member carrying it. The members themselves are kept.
export const useDeleteLabel = () => {
  const { bearedFetch } = useAuth()
  const { organization } = useOrganization()
  const invalidateMembers = useInvalidateMembers()

  return useMutation<DeleteMemberLabelResult, Error, string>({
    mutationFn: (id) =>
      bearedFetch<DeleteMemberLabelResult>(
        ApiEndpoints.OrganizationLabel.replace('{address}', requireOrganizationAddress(organization)).replace(
          '{labelId}',
          id
        ),
        { method: 'DELETE' }
      ),
    onSuccess: () => invalidateMembers(),
  })
}
