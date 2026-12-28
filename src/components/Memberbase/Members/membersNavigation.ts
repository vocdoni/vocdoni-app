import { generatePath, useNavigate, useSearchParams } from 'react-router'
import { Routes } from '~routes'
import { MEMBER_CONDITIONS, MemberCondition, MemberSort } from '~src/queries/members'

// The members list on page 1 with the given query params.
const firstPageUrl = (params: URLSearchParams) => {
  const query = params.toString()
  return `${generatePath(Routes.dashboard.memberbase.members, { page: '1' })}${query ? `?${query}` : ''}`
}

// Page 1 of the members list, keeping the other query params (page size, sort). React Router's
// navigate is used directly: RoutedPaginationProvider's setPage treats an empty query as "keep the
// current one", so it could not drop the sort params.
// `replace` leaves no history entry, for a move the user did not ask for: Back would return to the old page.
export const useGoToFirstPage = (options?: { replace: true }) => {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  return (update?: (params: URLSearchParams) => void) => {
    const params = new URLSearchParams(searchParams)
    update?.(params)
    const to = firstPageUrl(params)
    // Without options the call stays one argument, as every other move to page 1 makes it.
    if (options) navigate(to, options)
    else navigate(to)
  }
}

// `null` drops both params, which is the default order.
export const writeMemberSort = (params: URLSearchParams, sort: MemberSort | null) => {
  if (sort) {
    params.set('sortBy', sort.sortBy)
    params.set('sortOrder', sort.sortOrder)
  } else {
    params.delete('sortBy')
    params.delete('sortOrder')
  }
}

// The members list at page 1 for a census (no id: all members), keeping the sort. A census always lists pages
// of MEMBERS_PAGE_SIZE, so the page size is not kept.
const censusPath = (searchParams: URLSearchParams, id: string | null) => {
  const params = new URLSearchParams()
  for (const key of ['sortBy', 'sortOrder']) {
    const value = searchParams.get(key)
    if (value) params.set(key, value)
  }
  if (id) params.set('census', id)
  const query = params.toString()
  return `${generatePath(Routes.dashboard.memberbase.members, { page: '1' })}${query ? `?${query}` : ''}`
}

// The census the members list shows, from `?census=`; no param is all members. Moving to another census
// (or back to all members) goes to page 1 and keeps the sort. The page size and the label and condition
// filters are dropped too.
export const useCensusParam = () => {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const setCensus = (id: string | null, options?: { replace?: boolean }) =>
    navigate(censusPath(searchParams, id), options)

  return {
    censusId: searchParams.get('census') || null,
    setCensus,
    censusHref: (id: string | null) => censusPath(searchParams, id),
  }
}

// The review queue (`?view=review`) takes the place of the members list.
export const useReviewView = () => {
  const [searchParams] = useSearchParams()
  return searchParams.get('view') === 'review'
}

// The members a tracked import added (`?import=<id>`), read into the list filter.
export const useImportId = () => {
  const [searchParams] = useSearchParams()
  return searchParams.get('import') || null
}

// A comma list from a query param, empty parts left out.
const readList = (value: string | null) => (value ?? '').split(',').filter(Boolean)

const writeList = (params: URLSearchParams, key: string, values: string[]) => {
  if (values.length) params.set(key, values.join(','))
  else params.delete(key)
}

const isMemberCondition = (value: string): value is MemberCondition =>
  (MEMBER_CONDITIONS as readonly string[]).includes(value)

// The label and condition filters of the members list, from `?labels=` and `?conditions=`. Every change goes to
// page 1 and keeps the census, the sort and the page size. A filter is for the list, so it leaves the review queue.
export const useMemberFilters = () => {
  const [searchParams] = useSearchParams()
  const goToFirstPage = useGoToFirstPage()
  const labels = readList(searchParams.get('labels'))
  const conditions = readList(searchParams.get('conditions')).filter(isMemberCondition)

  const toggleLabel = (id: string) =>
    goToFirstPage((params) => {
      writeList(params, 'labels', labels.includes(id) ? labels.filter((label) => label !== id) : [...labels, id])
      params.delete('view')
    })

  const toggleCondition = (condition: MemberCondition) =>
    goToFirstPage((params) => {
      writeList(
        params,
        'conditions',
        conditions.includes(condition) ? conditions.filter((value) => value !== condition) : [...conditions, condition]
      )
      params.delete('view')
    })

  const clear = () =>
    goToFirstPage((params) => {
      params.delete('labels')
      params.delete('conditions')
    })

  return {
    labels,
    conditions,
    toggleLabel,
    toggleCondition,
    clear,
    isFiltered: labels.length > 0 || conditions.length > 0,
  }
}
