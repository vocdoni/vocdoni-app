import { generatePath, useNavigate, useSearchParams } from 'react-router'
import { Routes } from '~routes'
import { MemberSort } from '~src/queries/members'

// Page 1 of the members list, keeping the other query params (page size, sort). React Router's
// navigate is used directly: RoutedPaginationProvider's setPage treats an empty query as "keep the
// current one", so it could not drop the sort params.
export const useGoToFirstPage = () => {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  return (update?: (params: URLSearchParams) => void) => {
    const params = new URLSearchParams(searchParams)
    update?.(params)
    const query = params.toString()
    navigate(`${generatePath(Routes.dashboard.memberbase.members, { page: '1' })}${query ? `?${query}` : ''}`)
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

// The census the members list shows, from `?census=`; no param is all members. Moving to another census
// (or back to all members) goes to page 1 and keeps the sort. A census always lists pages of MEMBERS_PAGE_SIZE,
// so the page size is not kept.
export const useCensusParam = () => {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const setCensus = (id: string | null, options?: { replace?: boolean }) => {
    const params = new URLSearchParams()
    for (const key of ['sortBy', 'sortOrder']) {
      const value = searchParams.get(key)
      if (value) params.set(key, value)
    }
    if (id) params.set('census', id)
    const query = params.toString()
    navigate(`${generatePath(Routes.dashboard.memberbase.members, { page: '1' })}${query ? `?${query}` : ''}`, options)
  }

  return { censusId: searchParams.get('census') || null, setCensus }
}
