import { useMutation, useQueries, useQuery, useQueryClient, type PlaceholderDataFunction } from '@tanstack/react-query'
import { useOrganization } from '@vocdoni/react-components'
import { PaginationResponse } from '~src/queries/pagination'
import { useParams, useSearchParams } from 'react-router'
import { useCallback } from 'react'
import { ApiEndpoints, ApiError } from '~components/Auth/api'
import { useAuth } from '~components/Auth/useAuth'
import { requireOrganizationAddress } from '~utils/organization'
import { QueryKeys } from './keys'

export type Member = {
  id?: string
  memberNumber: string
  name: string
  surname: string
  email: string
  password: string
  phone: string
  nationalId: string
  birthDate: string
  weight?: string
  // Ids of the labels the member carries. Read-only here: the labels are assigned by their own endpoints.
  labels?: string[]
  // Read-only: the API never returns the password, only whether the member has one.
  hasPassword?: boolean
  // Read-only: the tracked import that added the member, if any.
  importId?: string
}

// Conditions a member can be filtered by, the keys of the summary's `conditions`.
export const MEMBER_CONDITIONS = ['noEmail', 'noPhone', 'noContact', 'invalidEmail', 'minor', 'under30'] as const

export type MemberCondition = (typeof MEMBER_CONDITIONS)[number]

// What GET /members and /members/summary select. `groupId` is a census; the auto group is not sent.
export type MemberFilter = {
  labels?: string[]
  notLabels?: string[]
  conditions?: MemberCondition[]
  search?: string
  groupId?: string
  // The members that a tracked import added.
  importId?: string
}

const joinedList = (values?: readonly string[]) => (values ?? []).filter(Boolean).join(',')

// The member filter as query params, in the form the backend reads. Empty parts are left out.
export const memberFilterParams = (filter: MemberFilter = {}): URLSearchParams => {
  const params = new URLSearchParams()
  const labels = joinedList(filter.labels)
  const notLabels = joinedList(filter.notLabels)
  const conditions = joinedList(filter.conditions)
  if (labels) params.set('labels', labels)
  if (notLabels) params.set('notLabels', notLabels)
  if (conditions) params.set('conditions', conditions)
  if (filter.search) params.set('search', filter.search)
  if (filter.groupId) params.set('groupId', filter.groupId)
  if (filter.importId) params.set('importId', filter.importId)
  return params
}

export type MembersSummary = {
  total: number
  matching: number
  conditions: Record<MemberCondition, number>
  // Members carrying each label, by label id. Only present once the backend sends it.
  labels?: Record<string, number>
}

export type MembersResponse = {
  members: Member[]
} & PaginationResponse

type AddMembersRequest = {
  members: Record<string, any>[]
  // Label ids given to every member added
  labels?: string[]
}

type AddMembersResponse = {
  jobId?: string
  count: number
  // Ids of the added members, in request order (default mode only)
  memberIds?: string[]
}

type PaginatedMembersProps = {
  search?: string
  // The search is passed on its own, so the filter never carries one.
  filter?: Omit<MemberFilter, 'search'>
  // Only the total is needed: asks for a single row and the caller reads `pagination.totalItems`.
  countOnly?: boolean
  enabled?: boolean
}

export type ImportJobStatus = 'pending' | 'completed' | 'failed'

export type ImportJob = {
  jobId: string
  type: string
  status: ImportJobStatus
  errors?: string[]
  result?: {
    added?: number
    updated?: number
    unchanged?: number
    review?: number
    importId?: string
    progress?: number
    total?: number
    // Set by an undo job (org_members_import_revert)
    removed?: number
    restored?: number
  }
}

type MembersData = {
  ids?: string[]
  all?: boolean
}

type EditMemberPayload = Partial<Member> & { id: string }

export const MEMBERS_PAGE_SIZE = 25

export const useUrlPagination = (defaultLimit = 10) => {
  const params = useParams()
  const [searchParams] = useSearchParams()
  const page = Number(params.page ?? 1)
  const limit = Number(searchParams.get('limit') ?? defaultLimit)
  return {
    page,
    limit,
  }
}

// Member fields the backend can order the list by (`sortBy` query param).
export const MEMBER_SORT_FIELDS = ['name', 'surname', 'email', 'memberNumber'] as const

export type MemberSortField = (typeof MEMBER_SORT_FIELDS)[number]

export type SortOrder = 'asc' | 'desc'

export type MemberSort = { sortBy: MemberSortField; sortOrder: SortOrder }

// What the backend orders by when the URL carries no sort. The UI shows it as the active sort too.
export const DEFAULT_MEMBER_SORT: MemberSort = { sortBy: 'name', sortOrder: 'asc' }

const isMemberSortField = (value: unknown): value is MemberSortField =>
  MEMBER_SORT_FIELDS.includes(value as MemberSortField)

// Header click cycle, starting from the active sort: a different column starts at asc, the same
// column goes asc -> desc, and desc -> null, which drops the sort params from the URL. The default
// order is also null, so it never gets a redundant explicit URL sort.
export const nextMemberSort = (current: MemberSort | null, field: MemberSortField): MemberSort | null => {
  if (current?.sortBy !== field) {
    const next: MemberSort = { sortBy: field, sortOrder: 'asc' }
    const isDefault = next.sortBy === DEFAULT_MEMBER_SORT.sortBy && next.sortOrder === DEFAULT_MEMBER_SORT.sortOrder
    return isDefault ? null : next
  }
  if (current.sortOrder === 'asc') return { sortBy: field, sortOrder: 'desc' }
  return null
}

// The explicit member sort from the URL, next to `limit`. Unknown values are ignored so a
// hand-edited URL falls back to the server's default order instead of a 400.
export const parseMemberSort = (searchParams: URLSearchParams): MemberSort | null => {
  const sortBy = searchParams.get('sortBy')
  const sortOrder: SortOrder = searchParams.get('sortOrder') === 'desc' ? 'desc' : 'asc'
  return isMemberSortField(sortBy) ? { sortBy, sortOrder } : null
}

// Only a query of the same organization and census (null for all members) may lend its rows. The check
// is positional on the members key prefix: `search` is also part of the key, so looking for the address
// anywhere in it would match another organization whose search term equals this address.
const isSameListQuery = (queryKey: readonly unknown[], address: string | undefined, groupKey: string | null) => {
  if (!address) return false
  const prefix = QueryKeys.organization.members(address)
  return prefix.every((part, index) => queryKey[index] === part) && queryKey[prefix.length] === groupKey
}

export const usePaginatedMembers = ({
  search = '',
  filter,
  countOnly = false,
  enabled = true,
}: PaginatedMembersProps) => {
  const { bearedFetch } = useAuth()
  const { organization } = useOrganization()
  const { page, limit } = useUrlPagination(MEMBERS_PAGE_SIZE)
  const [searchParams] = useSearchParams()
  const address = organization?.address

  const groupKey = filter?.groupId ?? null
  const effectivePage = countOnly ? 1 : page
  // `pagination.totalItems` is the size of the whole list whatever the page size, so one row is enough.
  const effectiveLimit = countOnly ? 1 : limit
  // Count readers ignore the sort, so they all share one cached query.
  const sort = countOnly ? null : parseMemberSort(searchParams)

  // Built with URLSearchParams so a search containing `?` or `&` can't break the query string.
  const query = new URLSearchParams({ page: String(effectivePage), limit: String(effectiveLimit), search })
  const filterParams = memberFilterParams(filter)
  filterParams.forEach((value, key) => query.set(key, value))
  if (sort) {
    query.set('sortBy', sort.sortBy)
    query.set('sortOrder', sort.sortOrder)
  }
  const fetchUrl = `${ApiEndpoints.OrganizationMembers.replace('{address}', address)}?${query}`

  // Stable across renders, so TanStack Query doesn't treat it as a new option on every render.
  const keepSameListRows = useCallback<PlaceholderDataFunction<MembersResponse, Error>>(
    (previousData, previousQuery) =>
      previousQuery && isSameListQuery(previousQuery.queryKey, address, groupKey) ? previousData : undefined,
    [address, groupKey]
  )

  return useQuery<MembersResponse, Error>({
    queryKey: [
      ...QueryKeys.organization.members(address),
      groupKey,
      effectivePage,
      effectiveLimit,
      search,
      filterParams.toString(),
      sort?.sortBy ?? null,
      sort?.sortOrder ?? null,
    ],
    enabled: !!address && enabled,
    queryFn: () => bearedFetch<MembersResponse>(fetchUrl),
    // Keep showing the current rows while another page, sort or search loads, so the table doesn't
    // collapse and jump. Only within the same organization and census, never another org's or census's members.
    placeholderData: keepSameListRows,
  })
}

// Unfiltered member total, fetched as a 1-item page instead of the whole list.
export const useMembersCount = () => {
  const query = usePaginatedMembers({ countOnly: true })
  return { ...query, total: query.data?.pagination?.totalItems }
}

// Member totals of several organizations, one cached one-item page each. Unknown or failed ones are left out.
export const useMembersCounts = (addresses: string[]) => {
  const { bearedFetch } = useAuth()

  return useQueries({
    queries: addresses.map((address) => ({
      queryKey: [...QueryKeys.organization.members(address), 'count'],
      queryFn: () =>
        bearedFetch<MembersResponse>(
          `${ApiEndpoints.OrganizationMembers.replace('{address}', address)}?page=1&limit=1&search=`
        ),
    })),
    combine: (results) =>
      Object.fromEntries(addresses.map((address, index) => [address, results[index].data?.pagination?.totalItems])),
  })
}

// Members matching a search, from the first 100 rows in the default order. Independent of the URL's page and sort.
export const useMembersSearch = (search: string, enabled: boolean) => {
  const { bearedFetch } = useAuth()
  const { organization } = useOrganization()
  const address = organization?.address

  const query = new URLSearchParams({ page: '1', limit: '100', search })
  const fetchUrl = `${ApiEndpoints.OrganizationMembers.replace('{address}', address)}?${query}`

  return useQuery<MembersResponse, Error>({
    queryKey: [...QueryKeys.organization.members(address), 'search', search],
    enabled: !!address && enabled,
    queryFn: () => bearedFetch<MembersResponse>(fetchUrl),
  })
}

// Group sizes, label counts and the census rows shown in the members list follow the members,
// so they are refreshed too.
export const useInvalidateMembers = () => {
  const queryClient = useQueryClient()
  const { organization } = useOrganization()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: QueryKeys.organization.members(organization?.address), exact: false }),
      queryClient.invalidateQueries({ queryKey: QueryKeys.organization.groups(organization?.address), exact: false }),
      queryClient.invalidateQueries({ queryKey: QueryKeys.organization.labels(organization?.address), exact: false }),
    ])
}

// Member names by id, from the member lists already in the query cache: the API has no lookup by id, so an id on no
// cached page is missing from the map, and the caller must not assume a name for it.
export const useCachedMemberNames = (ids: string[]) => {
  const queryClient = useQueryClient()
  const { organization } = useOrganization()
  const names = new Map<string, string>()
  if (ids.length === 0) return names
  const lists = queryClient.getQueriesData<MembersResponse>({
    queryKey: QueryKeys.organization.members(organization?.address),
  })
  for (const [, data] of lists) {
    for (const member of data?.members ?? []) {
      const name = [member.name, member.surname].filter(Boolean).join(' ')
      if (member.id && name && ids.includes(member.id)) names.set(member.id, name)
    }
  }
  return names
}

// Refetches only the member lists on screen (not the summary, the search or the side queries), so a save can wait
// for the list it lands in without waiting on retries of the others. Rejects when a list refetch fails.
export const useRefetchMemberList = () => {
  const queryClient = useQueryClient()
  const { organization } = useOrganization()
  return () => {
    const prefix = QueryKeys.organization.members(organization?.address)
    // Skips the known side keys rather than matching the list key's shape, so a new key costs a wait, not a stale close
    const sideKeys: unknown[] = [
      'search',
      'summary',
      'ids',
      'importJobProgress',
      'imports',
      'review',
      'next-number',
      'duplicates',
    ]
    return queryClient.refetchQueries(
      { queryKey: prefix, type: 'active', predicate: (query) => !sideKeys.includes(query.queryKey[prefix.length]) },
      // Joins the refetch the invalidation has just started instead of fetching again
      { throwOnError: true, cancelRefetch: false }
    )
  }
}

// Counts the members of the organization and those matching the filter. Its key is under the members prefix, so
// every member change refreshes it.
export const useMembersSummary = (filter: MemberFilter = {}) => {
  const { bearedFetch } = useAuth()
  const { organization } = useOrganization()
  const address = organization?.address

  const query = memberFilterParams(filter)
  const fetchUrl = `${ApiEndpoints.OrganizationMembersSummary.replace('{address}', address)}?${query}`

  return useQuery<MembersSummary, Error>({
    queryKey: [...QueryKeys.organization.members(address), 'summary', query.toString()],
    enabled: !!address,
    // Other tabs and the import job change the counts too, so they are never served stale.
    staleTime: 0,
    queryFn: () => bearedFetch<MembersSummary>(fetchUrl),
  })
}

// A bulk action that takes ids reads the whole filter this many members at a time, up to the page cap.
export const RESOLVE_PAGE_SIZE = 100
export const RESOLVE_MAX_PAGES = 50

export type ResolvedMemberIds = {
  ids: string[]
  // False when the page cap cut the list short: the caller must not act on a partial selection.
  complete: boolean
}

// Reads the ids of every member a filter selects, page by page up to the page cap. For actions that need the ids
// before they write.
export const useReadMemberIds = () => {
  const { bearedFetch } = useAuth()
  const { organization } = useOrganization()

  return useCallback(
    async (filter: MemberFilter): Promise<ResolvedMemberIds> => {
      const address = requireOrganizationAddress(organization)
      const ids: string[] = []
      for (let page = 1; page <= RESOLVE_MAX_PAGES; page++) {
        const query = memberFilterParams(filter)
        query.set('page', String(page))
        query.set('limit', String(RESOLVE_PAGE_SIZE))
        const response = await bearedFetch<MembersResponse>(
          `${ApiEndpoints.OrganizationMembers.replace('{address}', address)}?${query}`
        )
        for (const member of response.members) {
          if (member.id) ids.push(member.id)
        }
        if (!response.pagination.nextPage) return { ids, complete: true }
      }
      return { ids, complete: false }
    },
    [bearedFetch, organization]
  )
}

// The ids of every member a filter selects. Only enabled when an action needs them.
export const useResolveMemberIds = (filter: MemberFilter, enabled: boolean) => {
  const { organization } = useOrganization()
  const readIds = useReadMemberIds()

  return useQuery<ResolvedMemberIds, Error>({
    queryKey: [...QueryKeys.organization.members(organization?.address), 'ids', memberFilterParams(filter).toString()],
    enabled: enabled && !!organization?.address,
    // The selection follows the members, so it is never served stale.
    staleTime: 0,
    queryFn: () => readIds(filter),
  })
}

export const useAddMembers = (isAsync: boolean = false) => {
  const { bearedFetch } = useAuth()
  const { organization } = useOrganization()

  return useMutation<AddMembersResponse, Error, AddMembersRequest>({
    mutationKey: QueryKeys.organization.members(organization?.address),
    mutationFn: async ({ members, labels }) => {
      const baseUrl = ApiEndpoints.OrganizationMembers.replace('{address}', requireOrganizationAddress(organization))
      return await bearedFetch<AddMembersResponse>(`${baseUrl}?async=${isAsync}`, {
        body: { members, labels },
        method: 'POST',
      })
    },
  })
}

export const useEditMember = () => {
  const { bearedFetch } = useAuth()
  const { organization } = useOrganization()

  return useMutation<void, Error, EditMemberPayload>({
    mutationKey: QueryKeys.organization.members(organization?.address),
    mutationFn: async ({ id, ...member }) => {
      const baseUrl = ApiEndpoints.OrganizationMembers.replace('{address}', requireOrganizationAddress(organization))
      return await bearedFetch<void>(baseUrl, { body: { id, ...member }, method: 'PUT' })
    },
  })
}

export const useDeleteMembers = () => {
  const { bearedFetch } = useAuth()
  const { organization } = useOrganization()

  return useMutation<void, Error, MembersData>({
    mutationKey: QueryKeys.organization.members(organization?.address),
    mutationFn: async (body: MembersData) =>
      await bearedFetch<void>(
        ApiEndpoints.OrganizationMembers.replace('{address}', requireOrganizationAddress(organization)),
        { body, method: 'DELETE' }
      ),
  })
}

export const useImportJobProgress = (jobId: string | null) => {
  const { bearedFetch } = useAuth()
  const { organization } = useOrganization()

  // Authenticated so the response includes per-row import `errors`, which are
  // stripped for anonymous requests.
  const url = ApiEndpoints.Job.replace('{jobId}', jobId ?? '')

  return useQuery({
    enabled: Boolean(jobId && organization?.address),
    queryKey: QueryKeys.organization.membersImportProgress(organization?.address, jobId ?? undefined),
    queryFn: () => bearedFetch<ImportJob>(url),
    // A blip in the poll must not read as a failed import; a 404 means the job is gone, so retrying cannot help
    retry: (failureCount, error) => failureCount < 3 && !(error instanceof ApiError && error.response?.status === 404),
    // A job's status is only true now, and a revisit must not show it as still running
    staleTime: 0,
    refetchInterval: (query) => {
      const { data, status } = query.state
      if (status === 'error') return false
      if (!data || data.status === 'pending') return 2000
      return false
    },
    refetchOnWindowFocus: false,
  })
}
