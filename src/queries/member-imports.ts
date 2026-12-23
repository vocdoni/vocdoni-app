import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useOrganization } from '@vocdoni/react-components'
import { ApiEndpoints, apiErrorDetails, ErrorCode } from '~components/Auth/api'
import { useAuth } from '~components/Auth/useAuth'
import { PaginationResponse } from '~src/queries/pagination'
import { QueryKeys } from '~src/queries/keys'
import { type Member, useInvalidateMembers } from '~src/queries/members'
import { requireOrganizationAddress } from '~utils/organization'

// Why a row needs a look: the file's member matches several members, matches one by name only, and so on.
export type MemberMatchReason =
  | 'multipleMatches'
  | 'nameMismatch'
  | 'nameMatch'
  | 'identifierConflict'
  | 'duplicateInFile'
  | 'censusConflict'

export type MemberCheckStatus = 'new' | 'changed' | 'unchanged' | 'review'

export type MemberChange = {
  field: string
  // The stored value the file would replace
  from: string
}

export type MemberCheckRow = {
  status: MemberCheckStatus
  memberId?: string
  reason?: MemberMatchReason
  candidateIds?: string[]
  changes?: MemberChange[]
  newLabels?: string[]
  // Fields the check cannot compare (they are stored hashed), so the import's own figures are the final ones
  uncompared?: ('phone' | 'password')[]
  // Values the server blanked because they are not valid, so the row imports without them
  invalid?: ('email' | 'phone' | 'birthDate')[]
  // The number of members that match, which can be more than the candidates the response lists
  candidateCount?: number
}

export type MemberCheckSummary = {
  total: number
  new: number
  changed: number
  unchanged: number
  review: number
}

// `rows` follows the order of the members sent
export type MemberCheckResponse = {
  summary: MemberCheckSummary
  rows: MemberCheckRow[]
}

export type CheckMembersRequest = {
  members: Partial<Member>[]
  labels?: string[]
}

export type ImportMembersRequest = {
  members: Partial<Member>[]
  labels?: string[]
  source: { name: string }
}

export type ImportMembersResponse = {
  jobId: string
  importId: string
}

export type ImportRecordStatus = 'running' | 'completed' | 'failed' | 'reverting' | 'reverted' | 'revertFailed'

export type ImportRecord = {
  id: string
  jobId: string
  status: ImportRecordStatus
  // Omitted by the backend when the import has no file name
  source?: { name: string }
  labels: string[]
  total: number
  added: number
  updated: number
  unchanged: number
  review: number
  createdAt: string
  completedAt?: string | null
  revertibleUntil?: string | null
  revertedAt?: string | null
  revertJobId?: string | null
}

export type RevertImportResponse = {
  jobId: string
}

// Mirrors the backend's db.MaxImportRowCandidates: a row lists at most this many candidates
export const MAX_REVIEW_CANDIDATES = 10

export type ReviewQueueItem = {
  id: string
  reason: MemberMatchReason
  createdAt: string
  // The backend omits the import and the file name when they are empty. `row` is the 1-based position among the
  // members sent, not the file's row: a header, title or blank row in the file shifts it.
  source: { importId?: string; name?: string; row: number }
  member: Member
  candidates: Member[]
  candidateCount?: number
}

export type ReviewQueueResponse = {
  items: ReviewQueueItem[]
} & PaginationResponse

export type ReviewQueueParams = {
  importId?: string
  page: number
  limit: number
}

export type ReviewResolution = { action: 'create' } | { action: 'update'; memberId: string }

export type ResolveReviewItemRequest = {
  itemId: string
  resolution: ReviewResolution
}

// The backend omits both lists when they are empty
export type ResolveReviewItemResponse = {
  id: string
  censusJobIds?: string[]
  errors?: string[]
}

export type DropReviewItemsResponse = {
  count: number
}

export type NextMemberNumberResponse = {
  memberNumber: string
}

// Every field is optional: the lookup matches on whichever ones are given
export type DuplicateLookup = {
  id?: string
  memberNumber?: string
  nationalId?: string
  email?: string
}

export type MemberDuplicate = {
  member: Member
  matchedBy: ('memberNumber' | 'nationalId' | 'email')[]
}

export type MemberDuplicatesResponse = {
  duplicates: MemberDuplicate[]
}

const IMPORT_RECORD_POLL_MS = 2000

const memberIdsOf = (data: unknown): string[] => {
  const memberIds = (data as { memberIds?: unknown } | undefined)?.memberIds
  return Array.isArray(memberIds) ? memberIds.filter((id): id is string => typeof id === 'string') : []
}

export type RevertRefusal =
  | { kind: 'notRevertible' }
  | { kind: 'pastWindow' }
  | { kind: 'memberEdited'; memberIds: string[] }
  | { kind: 'signedFor' }
  | { kind: 'busy' }

// What an undo refusal means, or undefined for any other error. A refused undo changes nothing.
export const revertErrorKind = (error: unknown): RevertRefusal | undefined => {
  const details = apiErrorDetails(error)
  switch (details?.code) {
    case ErrorCode.ImportNotRevertible:
      return { kind: 'notRevertible' }
    case ErrorCode.ImportPastRevertWindow:
      return { kind: 'pastWindow' }
    case ErrorCode.ImportMemberEdited:
      return { kind: 'memberEdited', memberIds: memberIdsOf(details.data) }
    case ErrorCode.CensusMemberAlreadySignedFor:
      return { kind: 'signedFor' }
    case ErrorCode.ImportBusy:
    case ErrorCode.ImportInProgress:
      return { kind: 'busy' }
    default:
      return undefined
  }
}

export const useCheckMembers = () => {
  const { bearedFetch } = useAuth()
  const { organization } = useOrganization()

  return useMutation<MemberCheckResponse, Error, CheckMembersRequest>({
    mutationFn: (body) =>
      bearedFetch<MemberCheckResponse>(
        ApiEndpoints.OrganizationMembersImportCheck.replace('{address}', requireOrganizationAddress(organization)),
        { method: 'POST', body }
      ),
  })
}

// A tracked import: always a job, answered with the job and the import record ids.
export const useImportMembers = () => {
  const { bearedFetch } = useAuth()
  const { organization } = useOrganization()

  return useMutation<ImportMembersResponse, Error, ImportMembersRequest>({
    mutationFn: ({ members, labels, source }) =>
      bearedFetch<ImportMembersResponse>(
        ApiEndpoints.OrganizationMembers.replace('{address}', requireOrganizationAddress(organization)),
        { method: 'POST', body: { members, labels, source, mode: 'upsert', review: 'queue' } }
      ),
  })
}

// Polled every 2 s while the import runs or its undo is running, so the figures settle without a reload.
export const useImportRecord = (importId: string | null) => {
  const { bearedFetch } = useAuth()
  const { organization } = useOrganization()

  return useQuery<ImportRecord, Error>({
    enabled: Boolean(importId && organization?.address),
    queryKey: QueryKeys.organization.membersImport(organization?.address, importId ?? undefined),
    queryFn: () =>
      bearedFetch<ImportRecord>(
        ApiEndpoints.OrganizationMembersImport.replace('{address}', requireOrganizationAddress(organization)).replace(
          '{importId}',
          importId ?? ''
        )
      ),
    // A record's status is only true now, and a revisit must not show it as still running
    staleTime: 0,
    refetchInterval: (query) => {
      const status = query.state.data?.status
      return status === 'running' || status === 'reverting' ? IMPORT_RECORD_POLL_MS : false
    },
    refetchOnWindowFocus: false,
  })
}

// Answers 202 with the undo job; the refusals are read with revertErrorKind. The record is refetched on success,
// so the undo's status is polled from there.
export const useRevertImport = () => {
  const { bearedFetch } = useAuth()
  const { organization } = useOrganization()
  const queryClient = useQueryClient()
  const address = organization?.address

  return useMutation<RevertImportResponse, Error, string>({
    mutationFn: (importId) =>
      bearedFetch<RevertImportResponse>(
        ApiEndpoints.OrganizationMembersImportRevert.replace(
          '{address}',
          requireOrganizationAddress(organization)
        ).replace('{importId}', importId),
        { method: 'POST' }
      ),
    onSuccess: (_, importId) =>
      queryClient.invalidateQueries({ queryKey: QueryKeys.organization.membersImport(address, importId) }),
  })
}

// The queue, oldest first. `pagination.totalItems` is the size of the whole queue.
export const useReviewQueue = ({ importId, page, limit }: ReviewQueueParams) => {
  const { bearedFetch } = useAuth()
  const { organization } = useOrganization()
  const address = organization?.address

  const query = new URLSearchParams({ page: String(page), limit: String(limit) })
  if (importId) query.set('importId', importId)
  const fetchUrl = `${ApiEndpoints.OrganizationMembersReview.replace('{address}', address)}?${query}`

  return useQuery<ReviewQueueResponse, Error>({
    queryKey: [...QueryKeys.organization.membersReview(address), importId ?? null, page, limit],
    enabled: !!address,
    // Every member change can move items in or out of the queue
    staleTime: 0,
    queryFn: async () => {
      try {
        return await bearedFetch<ReviewQueueResponse>(fetchUrl)
      } catch (error) {
        // The backend answers 400 to a page past the last one; the first page's pagination
        // tells the view where the queue ends
        if (page <= 1 || apiErrorDetails(error)?.code !== ErrorCode.MalformedURLParam) throw error
        const firstPageQuery = new URLSearchParams(query)
        firstPageQuery.set('page', '1')
        const firstPage = await bearedFetch<ReviewQueueResponse>(
          `${ApiEndpoints.OrganizationMembersReview.replace('{address}', address)}?${firstPageQuery}`
        )
        return { items: [], pagination: firstPage.pagination }
      }
    },
  })
}

// The rail's count: a 1-item page, read through its total.
export const useReviewCount = () => {
  const query = useReviewQueue({ page: 1, limit: 1 })
  return { ...query, total: query.data?.pagination?.totalItems }
}

export const useResolveReviewItem = () => {
  const { bearedFetch } = useAuth()
  const { organization } = useOrganization()
  const invalidateMembers = useInvalidateMembers()

  return useMutation<ResolveReviewItemResponse, Error, ResolveReviewItemRequest>({
    mutationFn: ({ itemId, resolution }) =>
      bearedFetch<ResolveReviewItemResponse>(
        ApiEndpoints.OrganizationMembersReviewResolve.replace(
          '{address}',
          requireOrganizationAddress(organization)
        ).replace('{itemId}', itemId),
        { method: 'POST', body: resolution }
      ),
    // Not awaited: the caller's onSuccess moves on before the queue refetches
    onSuccess: () => {
      void invalidateMembers()
    },
  })
}

// Drops queued items without writing any member. Resolved items are not affected.
export const useDropReviewItems = () => {
  const { bearedFetch } = useAuth()
  const { organization } = useOrganization()
  const invalidateMembers = useInvalidateMembers()

  return useMutation<DropReviewItemsResponse, Error, { ids: string[] }>({
    mutationFn: (body) =>
      bearedFetch<DropReviewItemsResponse>(
        ApiEndpoints.OrganizationMembersReview.replace('{address}', requireOrganizationAddress(organization)),
        { method: 'DELETE', body }
      ),
    onSuccess: () => {
      void invalidateMembers()
    },
  })
}

// The number after the highest all-digit member number. It reserves nothing, so it is only a suggestion.
export const useNextMemberNumber = () => {
  const { bearedFetch } = useAuth()
  const { organization } = useOrganization()
  const address = organization?.address

  return useQuery<NextMemberNumberResponse, Error>({
    queryKey: QueryKeys.organization.membersNextNumber(address),
    enabled: !!address,
    staleTime: 0,
    queryFn: () =>
      bearedFetch<NextMemberNumberResponse>(ApiEndpoints.OrganizationMembersNextNumber.replace('{address}', address)),
  })
}

type Fetch = ReturnType<typeof useAuth>['bearedFetch']

const requestDuplicates = (bearedFetch: Fetch, address: string, lookup: DuplicateLookup) =>
  bearedFetch<MemberDuplicatesResponse>(ApiEndpoints.OrganizationMembersDuplicates.replace('{address}', address), {
    method: 'POST',
    body: lookup,
  })

// A POST that only reads: the lookup is the key, so each one is cached on its own.
export const useMemberDuplicates = (lookup: DuplicateLookup, enabled: boolean = true) => {
  const { bearedFetch } = useAuth()
  const { organization } = useOrganization()
  const address = organization?.address

  return useQuery<MemberDuplicatesResponse, Error>({
    queryKey: QueryKeys.organization.membersDuplicates(address, lookup),
    enabled: enabled && !!address,
    queryFn: () => requestDuplicates(bearedFetch, address, lookup),
  })
}

// The same lookup awaited once, for a save that must not go through on a taken value
export const useFetchMemberDuplicates = () => {
  const queryClient = useQueryClient()
  const { bearedFetch } = useAuth()
  const { organization } = useOrganization()
  const address = organization?.address

  return (lookup: DuplicateLookup) =>
    queryClient.fetchQuery<MemberDuplicatesResponse, Error>({
      queryKey: QueryKeys.organization.membersDuplicates(address, lookup),
      queryFn: () => requestDuplicates(bearedFetch, address, lookup),
      // A taken number is only known now: a cached answer from before a save would let a number be reused
      staleTime: 0,
    })
}
