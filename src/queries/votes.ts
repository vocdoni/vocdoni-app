import { useMutation, useQueries, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { VocdoniApiError } from '@vocdoni/api-client'
import type { VotingProcessResponse, VotingProcessResultsResponse } from '@vocdoni/api-types'
import { useOrganization } from '@vocdoni/react-components'
import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '~components/Auth/useAuth'
import { clearStoredDraftId } from '~components/Process/Create/draft-storage'
import { useToast } from '~components/Toast'
import { useVoteText } from '~i18n/use-vote-text'
import { useApiClient } from '~src/providers/ApiClientProvider'
import { sameAddress } from '~utils/address'
import { useNow } from '~utils/use-now'
import { toVoteRows, type VoteRow } from '~utils/vote-state'
import { useProfile } from './account'
import { QueryKeys } from './keys'
import { readRemembered, usePauseMemoryVersion } from './vote-pause'

// The API's page cap (saas-backend apicommon: default 10, max 100).
const VOTES_PAGE_LIMIT = 100
// 5,000 processes: past that the list needs server-side filters, not more round trips.
const VOTES_MAX_PAGES = 50
// An open list learns about a pause, an early end or a draft made elsewhere (window focus does not refetch).
const VOTES_REFRESH_MS = 60_000
// A census's vote list is read by the members page, which only needs to be fresh enough for a count.
const CENSUS_VOTES_STALE_MS = 30_000

/**
 * Every process of the organization, drafts included, in one cached array. The list API cannot filter by vote
 * state, count per state or sort, so the list derives all three on the client from the full set.
 * `published` is omitted on purpose: a manager then gets drafts too, which `published: false` + `status` cannot.
 */
export const useOrganizationVotes = ({
  staleTime = 0,
  refetchInterval = VOTES_REFRESH_MS,
}: { staleTime?: number; refetchInterval?: number | false } = {}) => {
  const { client } = useApiClient()
  const { organization } = useOrganization()
  const address = organization?.address

  return useQuery({
    queryKey: QueryKeys.organization.votes(address),
    enabled: !!address,
    // No stale time (the app default is 30 s): the list refetches on every visit, so a vote published or a draft saved
    // a moment ago shows at once. Filters are child routes of the same mounted page, so they never refetch.
    staleTime,
    refetchInterval,
    queryFn: async ({ signal, client: queryClient }) => {
      if (!address) throw new Error('Cannot list votes with no organization address selected')
      const processes: VotingProcessResponse[] = []
      let page: number | null = 1
      for (let count = 0; page && count < VOTES_MAX_PAGES; count++) {
        // The SDK's list takes no signal: stop between pages once the query is cancelled (another organization).
        signal.throwIfAborted()
        const response = await client.elections.list({ orgAddress: address, page, limit: VOTES_PAGE_LIMIT })
        processes.push(...response.processes)
        // The list on screen and the count beside it (useVotesCount) say the same
        queryClient.setQueryData(QueryKeys.organization.votesCount(address), response.pagination.totalItems)
        const next: number | null = response.pagination.nextPage
        page = next && next > page ? next : null
      }
      return processes
    },
  })
}

/** How many votes the organization has, drafts included: the total of a one-item page, not the whole list. */
export const useVotesCount = () => {
  const { client } = useApiClient()
  const { organization } = useOrganization()
  const address = organization?.address

  return useQuery({
    queryKey: QueryKeys.organization.votesCount(address),
    enabled: !!address,
    queryFn: async () => {
      if (!address) throw new Error('Cannot count votes with no organization address selected')
      const { pagination } = await client.elections.list({ orgAddress: address, page: 1, limit: 1 })
      return pagination.totalItems
    },
  })
}

// The most processes useOrganizationVotes reads (its page cap times the page size): past it the list is cut short.
const VOTES_READ_LIMIT = VOTES_MAX_PAGES * VOTES_PAGE_LIMIT

/**
 * The votes that use one census, drafts included, with their state. `groupId` is the census's group, or the
 * all-members group for an org-wide census. `complete` is false while the votes load and when the read was cut short,
 * so a count from `rows` is only exact when it is true.
 */
export const useCensusVotes = (groupId: string | undefined): { rows: VoteRow[]; complete: boolean } => {
  // No refresh of its own: the votes page keeps the list fresh, and a count a few seconds old is good enough here.
  const { data: processes } = useOrganizationVotes({ staleTime: CENSUS_VOTES_STALE_MS, refetchInterval: false })
  const now = useNow()
  const memoryVersion = usePauseMemoryVersion()
  const rows = useMemo(
    () =>
      toVoteRows(
        (processes ?? []).filter((process) => !!groupId && process.census?.groupId === groupId),
        now,
        readRemembered
      ),
    [processes, groupId, now, memoryVersion]
  )
  return { rows, complete: !!processes && processes.length < VOTES_READ_LIMIT }
}

/** A vote's name in a list or a sentence: its title, else what a draft without one is called (as the votes list shows). */
export const useVoteTitle = () => {
  const { t } = useTranslation()
  const { text } = useVoteText()
  return ({ process, state }: VoteRow): string =>
    text(process.title) ||
    (state === 'draft' ? t('drafts.not_defined', { defaultValue: 'Not defined yet' }) : process.id)
}

/**
 * Marks the votes list stale. Call it after anything that adds or changes a process behind the list's back: a
 * publish, a draft save and the header actions.
 */
export const useInvalidateVotes = () => {
  const queryClient = useQueryClient()
  return useCallback(() => queryClient.invalidateQueries({ queryKey: QueryKeys.organization.votesAll }), [queryClient])
}

/** Final tallies never change, so once every question's are final the read stays fresh for good. */
export const resultsStaleTime = (data: VotingProcessResultsResponse | null | undefined): number =>
  data?.questions.length && data.questions.every((question) => question.finalResults) ? Infinity : 30_000

/**
 * Results of the given processes, read through the same query the vote page's ElectionProvider observes (same key,
 * same 404-as-null). Callers pass only the rows on screen that show a figure.
 */
export const useVotesResults = (processIds: readonly string[]) => {
  const { client } = useApiClient()
  // Stable for a given id list, so the combined map keeps its identity between renders and memos below hold.
  const combine = useCallback(
    (queries: UseQueryResult<VotingProcessResultsResponse | null>[]) =>
      Object.fromEntries(queries.map((query, index) => [processIds[index], query.data])) as Record<
        string,
        VotingProcessResultsResponse | null | undefined
      >,
    [processIds]
  )

  return useQueries({
    queries: processIds.map((id) => ({
      queryKey: QueryKeys.election.results(id),
      queryFn: () =>
        client.elections.getResults(id).catch((error: unknown) => {
          if (error instanceof VocdoniApiError && error.status === 404) return null
          throw error
        }),
      staleTime: (query: { state: { data?: VotingProcessResultsResponse | null } }) =>
        resultsStaleTime(query.state.data),
    })),
    combine,
  })
}

/** Deletes a draft; moved here from the old drafts page. Refreshes the votes list. */
export const useDeleteDraft = () => {
  const { t } = useTranslation()
  const { client } = useApiClient()
  const { organization } = useOrganization()
  const queryClient = useQueryClient()
  const toast = useToast()

  return useMutation<void, unknown, { draftId: string; silent?: boolean }>({
    mutationFn: ({ draftId }) => client.elections.delete(draftId),
    onSuccess: (_data, variables) => {
      // Only forget the resumable draft pointer once the server deleted it, and only when it points at this draft
      clearStoredDraftId(organization?.address, variables.draftId)
      if (!variables.silent) {
        toast({
          title: t('drafts.deleted_draft', { defaultValue: 'Draft deleted successfully' }),
          type: 'success',
          duration: 3000,
          closable: true,
        })
      }
      void queryClient.invalidateQueries({ queryKey: QueryKeys.organization.votesAll })
    },
    onError: (error, variables) => {
      if (variables.silent) return
      console.error('Draft deletion failed', error)
      toast({
        title: t('votes.list.delete_error', { defaultValue: 'The draft could not be deleted' }),
        description: t('votes.error.other', { defaultValue: 'Something went wrong. Reload the page and try again.' }),
        type: 'error',
        duration: 7000,
        closable: true,
      })
    },
  })
}

/**
 * Managers and admins may change the votes of the selected organization, and only admins extend their end dates. All
 * false until the profile loads. Call it once per screen, never per button or row: every `useProfile` runs its own retry.
 */
export const useVotePermissions = () => {
  const { currentAddress } = useAuth()
  const { data: profile } = useProfile()
  const membership = profile?.organizations.find((org) => sameAddress(org.organization.address, currentAddress))
  const role = membership?.role.toLowerCase()
  return { canManage: role === 'admin' || role === 'manager', isAdmin: role === 'admin' }
}

export const useCanManageVotes = () => useVotePermissions().canManage
