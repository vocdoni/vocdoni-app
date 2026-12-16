import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useOrganization } from '@vocdoni/react-components'
import { PaginationResponse } from '~src/queries/pagination'
import { ApiEndpoints } from '~components/Auth/api'
import { useAuth } from '~components/Auth/useAuth'
import { QueryKeys } from '~src/queries/keys'
import { Member, MEMBERS_PAGE_SIZE, MemberFilter } from '~src/queries/members'
import { AnalyticsEvents, trackAnalyticsEvent } from '~utils/analytics'
import { requireOrganizationAddress } from '~utils/organization'

export type Group = {
  id: string
  title: string
  description: string
  createdAt: string
  updatedAt: string
  censusIds: string[]
  membersCount: number
  isAutoGroup?: boolean
}

export type GroupsResponse = {
  groups: Group[]
} & PaginationResponse

export const getNextGroupsPageParam = (lastPage: GroupsResponse) => {
  const { currentPage, lastPage: lastPageNumber } = lastPage.pagination
  if (currentPage < lastPageNumber) return currentPage + 1
  return undefined
}

export type GroupMembers = {
  members: Partial<Member>[]
} & PaginationResponse

export type GroupMembersQueryData = GroupMembers

export type GroupData = {
  title: string
  description?: string
  memberIDs?: string[]
  includeAllMembers?: boolean
  // Resolved to members once, at creation: the census does not follow the filter afterwards.
  filter?: MemberFilter
}

export type UpdateGroupData = {
  title?: string
  description?: string
  addMembers?: string[]
  removeMembers?: string[]
}

export const useGroups = (limit: number = 6) => {
  const { bearedFetch } = useAuth()
  const { organization } = useOrganization()

  return useInfiniteQuery<GroupsResponse, Error, Group[]>({
    queryKey: QueryKeys.organization.groups(organization?.address),
    enabled: !!organization?.address,
    // Adding, deleting or importing members changes group sizes without invalidating this query
    staleTime: 0,
    refetchOnWindowFocus: false,
    initialPageParam: 1,
    queryFn: ({ pageParam = 1 }) =>
      bearedFetch<GroupsResponse>(
        ApiEndpoints.OrganizationGroups.replace('{address}', organization?.address) +
          `?page=${pageParam}&limit=${limit}`
      ),
    getNextPageParam: (lastPage) => getNextGroupsPageParam(lastPage),
    select: (data) => data.pages.flatMap((page) => page.groups),
  })
}

// Every census and the auto group, fetched page by page. Use it where the whole list is needed at once (the rail).
export const useAllGroups = () => {
  const { bearedFetch } = useAuth()
  const { organization } = useOrganization()

  return useQuery<Group[], Error, { censuses: Group[]; autoGroup?: Group }>({
    queryKey: [...QueryKeys.organization.groups(organization?.address), 'all'],
    enabled: !!organization?.address,
    // Adding, deleting or importing members changes group sizes without invalidating this query
    staleTime: 0,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const groups: Group[] = []
      let page: number | undefined = 1
      while (page) {
        const response = await bearedFetch<GroupsResponse>(
          ApiEndpoints.OrganizationGroups.replace('{address}', organization?.address) + `?page=${page}&limit=100`
        )
        groups.push(...response.groups)
        page = getNextGroupsPageParam(response)
      }
      return groups
    },
    select: (groups) => ({
      censuses: groups.filter((group) => !group.isAutoGroup),
      autoGroup: groups.find((group) => group.isAutoGroup),
    }),
  })
}

// The single-group endpoint counts members only for the auto group; ordinary groups send their member ids.
type GroupDetails = Omit<Group, 'membersCount'> & { membersCount?: number; memberIds?: string[] }

export type GroupWithMembers = Group & { memberIds?: string[] }

export const withMembersCount = (group: GroupDetails): GroupWithMembers => ({
  ...group,
  membersCount: group.membersCount ?? group.memberIds?.length ?? 0,
})

// For a group outside the pages useGroups has loaded (e.g. a draft's group on page 2+).
export const useGroup = (groupId: string, enabled: boolean = true) => {
  const { bearedFetch } = useAuth()
  const { organization } = useOrganization()

  return useQuery<GroupDetails, Error, GroupWithMembers>({
    queryKey: [...QueryKeys.organization.groups(organization?.address), groupId],
    enabled: enabled && !!organization?.address && !!groupId,
    // Adding, deleting or importing members changes group sizes without invalidating this query
    staleTime: 0,
    refetchOnWindowFocus: false,
    queryFn: () =>
      bearedFetch<GroupDetails>(
        ApiEndpoints.OrganizationGroup.replace('{address}', organization?.address).replace('{groupId}', groupId)
      ),
    select: withMembersCount,
  })
}

export type CreatedGroup = { id: string; membersCount: number }

// The server counts the members of the new census, whatever the body chose them with.
export const useCreateGroup = () => {
  const { bearedFetch } = useAuth()
  const { organization } = useOrganization()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (body: GroupData): Promise<CreatedGroup> => {
      // The server leaves membersCount out when it is zero.
      const { id, membersCount } = await bearedFetch<{ id: string; membersCount?: number }>(
        ApiEndpoints.OrganizationGroups.replace('{address}', requireOrganizationAddress(organization)),
        {
          method: 'POST',
          body,
        }
      )
      return { id, membersCount: membersCount ?? 0 }
    },
    onSuccess: (group) => {
      trackAnalyticsEvent({
        name: AnalyticsEvents.MemberGroupCreated,
        props: { group_size: group.membersCount },
      })
      return queryClient.invalidateQueries({
        queryKey: QueryKeys.organization.groups(organization?.address),
      })
    },
  })
}

export const useDeleteGroup = () => {
  const { bearedFetch } = useAuth()
  const { organization } = useOrganization()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (groupId: string) => {
      await bearedFetch<void>(
        ApiEndpoints.OrganizationGroup.replace('{address}', requireOrganizationAddress(organization)).replace(
          '{groupId}',
          groupId
        ),
        { method: 'DELETE' }
      )
    },
    onSuccess: () => {
      trackAnalyticsEvent({ name: AnalyticsEvents.MemberGroupDeleted })
      queryClient.invalidateQueries({
        queryKey: QueryKeys.organization.groups(organization?.address),
        exact: false,
      })
    },
  })
}

// True when two keys differ at most in their last part (the page).
const sameKeyBeforePage = (a: readonly unknown[], b: readonly unknown[]) =>
  a.length === b.length && a.slice(0, -1).every((part, index) => part === b[index])

export const useGroupMembers = (groupId: string, page, isOpen: boolean = false) => {
  const { bearedFetch } = useAuth()
  const { organization } = useOrganization()

  const baseUrl = ApiEndpoints.OrganizationGroupMembers.replace('{address}', organization?.address).replace(
    '{groupId}',
    groupId
  )
  const fetchUrl = `${baseUrl}?page=${page}&limit=${MEMBERS_PAGE_SIZE}`
  const queryKey = [...QueryKeys.organization.groups(organization?.address), groupId, MEMBERS_PAGE_SIZE, page]

  return useQuery<GroupMembers, Error, GroupMembersQueryData>({
    enabled: !!organization?.address && !!groupId && isOpen,
    queryKey,
    queryFn: () => bearedFetch<GroupMembers>(fetchUrl),
    // Adding, deleting or importing members changes group sizes without invalidating this query
    staleTime: 0,
    refetchOnWindowFocus: false,
    // Keep the current rows on screen while another page loads, but never lend them to another group or
    // organization: the key is [...prefix, groupId, limit, page], so everything before the page must match.
    placeholderData: (previousData, previousQuery) =>
      previousQuery && sameKeyBeforePage(previousQuery.queryKey, queryKey) ? previousData : undefined,
  })
}

export const useUpdateGroup = () => {
  const { bearedFetch } = useAuth()
  const { organization } = useOrganization()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ groupId, body }: { groupId: string; body: UpdateGroupData }) => {
      await bearedFetch(
        ApiEndpoints.OrganizationGroup.replace('{address}', requireOrganizationAddress(organization)).replace(
          '{groupId}',
          groupId
        ),
        { method: 'PUT', body }
      )
    },
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: QueryKeys.organization.groups(organization?.address),
      }),
  })
}

// Creates a census with the members of another, under the given title. The auto group stores no member ids, so it
// cannot be duplicated: the UI does not offer it.
export const useDuplicateGroup = () => {
  const { bearedFetch } = useAuth()
  const { organization } = useOrganization()
  const queryClient = useQueryClient()

  return useMutation<string, Error, { groupId: string; title: string }>({
    mutationFn: async ({ groupId, title }) => {
      const address = requireOrganizationAddress(organization)
      const group = await bearedFetch<GroupDetails>(
        ApiEndpoints.OrganizationGroup.replace('{address}', address).replace('{groupId}', groupId)
      )
      if (!group.memberIds) throw new Error(`group ${groupId} has no member ids to duplicate`)
      const { id } = await bearedFetch<{ id: string }>(ApiEndpoints.OrganizationGroups.replace('{address}', address), {
        method: 'POST',
        body: { title, memberIDs: group.memberIds },
      })
      trackAnalyticsEvent({ name: AnalyticsEvents.MemberGroupCreated, props: { group_size: group.memberIds.length } })
      return id
    },
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: QueryKeys.organization.groups(organization?.address),
      }),
  })
}
