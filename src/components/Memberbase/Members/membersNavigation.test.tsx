import { act, renderHook, waitFor } from '@testing-library/react'
import { ReactNode } from 'react'
import { generatePath, useLocation, useNavigationType } from 'react-router'
import { Routes } from '~routes'
import { QueryKeys } from '~src/queries/keys'
import { AllProviders, createTestQueryClient, TestMemoryRouter } from '~src/test-utils'
import { getAuthMock, setAuthMock, setReactProvidersMock } from '~src/test-utils-react-providers-mock'
import { useCensusParam, useMemberFilters } from './membersNavigation'

vi.mock('~components/Auth/useAuth', () => ({
  useAuth: () => getAuthMock(),
}))

const firstPage = generatePath(Routes.dashboard.memberbase.members, { page: '1' })

const labels = [
  { id: 'l1', name: 'Volunteers', membersCount: 3, createdAt: '', updatedAt: '' },
  { id: 'l2', name: 'Board', membersCount: 1, createdAt: '', updatedAt: '' },
]

// `cached` seeds the labels already in the query cache; the fetch then answers `labels`.
const renderFilters = (
  url: string,
  { cached, fetched = labels }: { cached?: typeof labels; fetched?: typeof labels } = {}
) => {
  const bearedFetch = vi.fn((path: string) =>
    Promise.resolve(path.endsWith('/labels') ? { labels: fetched, max: 10 } : { members: [], pagination: {} })
  )
  setAuthMock({ bearedFetch })
  setReactProvidersMock({ useOrganization: () => ({ organization: { address: '0xorg' } }) })
  const queryClient = createTestQueryClient()
  if (cached) queryClient.setQueryData(QueryKeys.organization.labels('0xorg'), { labels: cached, max: 10 })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <AllProviders queryClient={queryClient}>
      <TestMemoryRouter initialEntries={[url]}>{children}</TestMemoryRouter>
    </AllProviders>
  )
  return renderHook(
    () => ({
      filters: useMemberFilters(),
      location: useLocation(),
      census: useCensusParam(),
      navigationType: useNavigationType(),
    }),
    { wrapper }
  )
}

describe('useMemberFilters', () => {
  it('reads the labels and conditions from the URL, leaving out unknown conditions', () => {
    const { result } = renderFilters('/?labels=l1,,l2&conditions=noEmail,bogus')

    expect(result.current.filters.labels).toEqual(['l1', 'l2'])
    expect(result.current.filters.conditions).toEqual(['noEmail'])
    expect(result.current.filters.isFiltered).toBe(true)
  })

  it('adds a label on page 1 and keeps the census, the sort and the page size', async () => {
    const { result } = renderFilters('/2?census=c1&limit=50&sortBy=surname&sortOrder=desc&labels=l1')

    act(() => result.current.filters.toggleLabel('l2'))

    expect(result.current.location.pathname).toBe(firstPage)
    const params = new URLSearchParams(result.current.location.search)
    expect(params.get('labels')).toBe('l1,l2')
    expect(params.get('census')).toBe('c1')
    expect(params.get('limit')).toBe('50')
    expect(params.get('sortBy')).toBe('surname')
    expect(params.get('sortOrder')).toBe('desc')
  })

  it('removes a label that is already filtered', () => {
    const { result } = renderFilters('/?labels=l1,l2')

    act(() => result.current.filters.toggleLabel('l1'))

    expect(new URLSearchParams(result.current.location.search).get('labels')).toBe('l2')
  })

  it('drops the labels param once the last label is removed', () => {
    const { result } = renderFilters('/?labels=l1')

    act(() => result.current.filters.toggleLabel('l1'))

    expect(result.current.location.search).toBe('')
  })

  it('toggles a condition without touching the labels', () => {
    const { result } = renderFilters('/?labels=l1&conditions=noEmail')

    act(() => result.current.filters.toggleCondition('under30'))
    expect(new URLSearchParams(result.current.location.search).get('conditions')).toBe('noEmail,under30')

    act(() => result.current.filters.toggleCondition('noEmail'))
    const params = new URLSearchParams(result.current.location.search)
    expect(params.get('conditions')).toBe('under30')
    expect(params.get('labels')).toBe('l1')
  })

  it('clears every filter and keeps the census', () => {
    const { result } = renderFilters('/?census=c1&labels=l1&conditions=noEmail')

    act(() => result.current.filters.clear())

    expect(result.current.location.search).toBe('?census=c1')
    expect(result.current.filters.isFiltered).toBe(false)
  })

  it('removes a label that no longer exists, replacing the entry', async () => {
    const { result } = renderFilters('/?labels=l1,gone')

    await waitFor(() => expect(new URLSearchParams(result.current.location.search).get('labels')).toBe('l1'))
    expect(result.current.location.pathname).toBe(firstPage)
    expect(result.current.navigationType).toBe('REPLACE')
  })

  it('keeps a label that is only in the cache until the labels settle', async () => {
    const { result } = renderFilters('/?labels=l2', { cached: [labels[0]], fetched: labels })

    await waitFor(() => expect(result.current.filters.labels).toEqual(['l2']))
    await waitFor(() => expect(result.current.location.search).toBe('?labels=l2'))
    expect(result.current.navigationType).toBe('POP')
  })
})

describe('useCensusParam', () => {
  it('drops the label and condition filters when the census changes', () => {
    const { result } = renderFilters('/?labels=l1&conditions=noEmail&sortBy=email&sortOrder=asc')

    act(() => result.current.census.setCensus('c2'))

    expect(result.current.location.search).toBe('?sortBy=email&sortOrder=asc&census=c2')
  })
})
