import { type MemberFilter, useMembersSummary, useResolveMemberIds } from '~src/queries/members'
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
  // The filter has no search, census, label or condition, so it matches every member
  unfiltered: boolean
  // Ids to change. In "all matching" mode they are resolved first, so the action waits for `complete`.
  ids: string[]
  complete: boolean
  // The filter matches more members than the resolver reads, so the action is refused
  tooMany: boolean
  // Every row on the page is selected and the filter matches more than the page holds
  canSelectAll: boolean
}

export const useBulkSelection = (filter: MemberFilter): BulkSelection => {
  const { allMatching, allVisibleSelected, data, selectedRows } = useTable()
  const { data: summary } = useMembersSummary(filter)
  const { data: resolved } = useResolveMemberIds(filter, allMatching)
  const matching = summary?.matching ?? 0
  const unfiltered = !filter.search && !filter.groupId && !filter.labels?.length && !filter.conditions?.length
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
      tooMany: false,
      canSelectAll,
    }
  }
  return {
    count: matching,
    matching,
    allMatching,
    filter,
    unfiltered,
    ids: resolved?.ids ?? [],
    complete: resolved?.complete === true,
    tooMany: resolved?.complete === false,
    canSelectAll,
  }
}
