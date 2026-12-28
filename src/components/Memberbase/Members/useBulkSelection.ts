import { useEffect, useState } from 'react'
import {
  type MemberFilter,
  RESOLVE_MAX_PAGES,
  RESOLVE_PAGE_SIZE,
  useMembersSummary,
  useResolveMemberIds,
} from '~src/queries/members'
import { useTable } from '../TableProvider'

// What a bulk action works on: the rows the table selected, or every member the list filter matches.
export type BulkSelection = {
  // Members the action targets
  count: number
  // Members the list filter matches, on any page
  matching: number
  allMatching: boolean
  // The list filter, which a census can take in place of ids
  filter: MemberFilter
  // The filter has no search, census, import, label or condition, so it matches every member
  unfiltered: boolean
  // Ids to change. In "all matching" mode they are resolved first, so an action that takes ids waits for `complete`.
  ids: string[]
  complete: boolean
  // The ids are being read, or the count is not known yet
  resolving: boolean
  // Reading the ids failed; `retry` reads them again
  failed: boolean
  retry: () => void
  // Asks for the ids of an unfiltered selection, which are read only when an action needs them
  requestIds: () => void
  // The filter matches more members than the ids can be read for, so an action that takes ids is refused
  tooMany: boolean
  // Every row on the page is selected and the filter matches more than the page holds
  canSelectAll: boolean
}

export const useBulkSelection = (filter: MemberFilter): BulkSelection => {
  const { allMatching, allVisibleSelected, data, selectedRows } = useTable()
  const { data: summary } = useMembersSummary(filter)
  const [idsRequested, setIdsRequested] = useState(false)
  // Back to no request once the selection is gone
  useEffect(() => {
    if (!allMatching) setIdsRequested(false)
  }, [allMatching])

  const matching = summary?.matching ?? 0
  const unfiltered =
    !filter.search && !filter.groupId && !filter.importId && !filter.labels?.length && !filter.conditions?.length
  const tooMany = allMatching && matching > RESOLVE_MAX_PAGES * RESOLVE_PAGE_SIZE
  // An unfiltered list needs no ids for label, delete-all or new census actions, so they are read only when asked for
  const resolver = useResolveMemberIds(filter, allMatching && !tooMany && (!unfiltered || idsRequested))
  const canSelectAll = !allMatching && !!allVisibleSelected && matching > data.length

  if (!allMatching) {
    return {
      count: selectedRows.length,
      matching,
      allMatching,
      filter,
      unfiltered,
      ids: selectedRows.map((row) => row.id),
      complete: true,
      resolving: false,
      failed: false,
      retry: () => undefined,
      requestIds: () => undefined,
      tooMany: false,
      canSelectAll,
    }
  }
  const resolving = !summary || resolver.isFetching
  const failed = resolver.isError
  return {
    count: matching,
    matching,
    allMatching,
    filter,
    unfiltered,
    ids: resolver.data?.ids ?? [],
    complete: !tooMany && !resolving && !failed && resolver.data?.complete === true,
    resolving,
    failed,
    retry: () => resolver.refetch(),
    requestIds: () => setIdsRequested(true),
    tooMany,
    canSelectAll,
  }
}
