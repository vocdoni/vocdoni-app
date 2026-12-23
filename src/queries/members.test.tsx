import { useQuery, type QueryClient } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { ApiError } from '~components/Auth/api'
import { QueryKeys } from '~src/queries/keys'
import { AllProviders, createTestQueryClient, TestMemoryRouter } from '~src/test-utils'
import { getAuthMock, setAuthMock, setReactProvidersMock } from '~src/test-utils-react-providers-mock'
import {
  nextMemberSort,
  parseMemberSort,
  useImportJobProgress,
  memberFilterParams,
  useInvalidateMembers,
  useMembersCount,
  useMembersSearch,
  useCachedMemberNames,
  useMembersSummary,
  usePaginatedMembers,
  useRefetchMemberList,
} from './members'

vi.mock('~components/Auth/useAuth', () => ({
  useAuth: () => getAuthMock(),
}))

describe('parseMemberSort', () => {
  it('reads a valid sort from the URL', () => {
    expect(parseMemberSort(new URLSearchParams('sortBy=email&sortOrder=desc'))).toEqual({
      sortBy: 'email',
      sortOrder: 'desc',
    })
  })

  it('returns null when there is no valid sort, leaving the default to the caller', () => {
    expect(parseMemberSort(new URLSearchParams(''))).toBeNull()
    expect(parseMemberSort(new URLSearchParams('sortBy=phone&sortOrder=desc'))).toBeNull()
  })
})

describe('nextMemberSort', () => {
  it('starts a column other than the active one ascending', () => {
    expect(nextMemberSort({ sortBy: 'name', sortOrder: 'asc' }, 'surname')).toEqual({
      sortBy: 'surname',
      sortOrder: 'asc',
    })
  })

  it('drops the sort instead of writing the default order explicitly', () => {
    expect(nextMemberSort({ sortBy: 'surname', sortOrder: 'desc' }, 'name')).toBeNull()
  })

  it('cycles the active column asc -> desc -> unsorted', () => {
    // The default sort (name asc) is the active one when the URL has no sort.
    expect(nextMemberSort({ sortBy: 'name', sortOrder: 'asc' }, 'name')).toEqual({
      sortBy: 'name',
      sortOrder: 'desc',
    })
    expect(nextMemberSort({ sortBy: 'name', sortOrder: 'desc' }, 'name')).toBeNull()
  })

  it('switches to a different column ascending from a descending one', () => {
    expect(nextMemberSort({ sortBy: 'name', sortOrder: 'desc' }, 'memberNumber')).toEqual({
      sortBy: 'memberNumber',
      sortOrder: 'asc',
    })
  })
})

describe('usePaginatedMembers sorting', () => {
  const renderMembersHook = (url: string, props: Parameters<typeof usePaginatedMembers>[0] = {}) => {
    const bearedFetch = vi.fn().mockResolvedValue({ members: [], pagination: {} })
    setAuthMock({ bearedFetch })
    setReactProvidersMock({ useOrganization: () => ({ organization: { address: '0xorg' } }) })
    const queryClient = createTestQueryClient()
    const wrapper = ({ children }: { children: ReactNode }) => (
      <AllProviders queryClient={queryClient}>
        <TestMemoryRouter initialEntries={[url]}>{children}</TestMemoryRouter>
      </AllProviders>
    )
    renderHook(() => usePaginatedMembers(props), { wrapper })
    return { bearedFetch, queryClient }
  }

  it('sends the URL sort to the backend', async () => {
    const { bearedFetch } = renderMembersHook('/?limit=20&sortBy=surname&sortOrder=desc', {
      search: 'ada',
    })

    await waitFor(() => expect(bearedFetch).toHaveBeenCalled())
    expect(bearedFetch).toHaveBeenCalledWith(
      'organizations/0xorg/members?page=1&limit=20&search=ada&sortBy=surname&sortOrder=desc'
    )
  })

  it('asks for 25 members a page unless the URL sets a limit', async () => {
    const { bearedFetch } = renderMembersHook('/')

    await waitFor(() => expect(bearedFetch).toHaveBeenCalled())
    expect(bearedFetch).toHaveBeenCalledWith('organizations/0xorg/members?page=1&limit=25&search=')
  })

  it('fetches again with the new sort when the URL sort changes', async () => {
    const bearedFetch = vi.fn().mockResolvedValue({ members: [], pagination: {} })
    setAuthMock({ bearedFetch })
    setReactProvidersMock({ useOrganization: () => ({ organization: { address: '0xorg' } }) })
    const queryClient = createTestQueryClient()
    const wrapper = ({ children }: { children: ReactNode }) => (
      <AllProviders queryClient={queryClient}>
        <TestMemoryRouter initialEntries={['/?sortBy=surname&sortOrder=asc']}>{children}</TestMemoryRouter>
      </AllProviders>
    )
    const { result } = renderHook(() => ({ query: usePaginatedMembers({}), navigate: useNavigate() }), { wrapper })

    await waitFor(() => expect(bearedFetch).toHaveBeenCalledTimes(1))
    act(() => {
      result.current.navigate('/?sortBy=surname&sortOrder=desc')
    })

    await waitFor(() => expect(bearedFetch).toHaveBeenCalledTimes(2))
    expect(bearedFetch).toHaveBeenLastCalledWith(
      'organizations/0xorg/members?page=1&limit=25&search=&sortBy=surname&sortOrder=desc'
    )
  })

  it('keeps the sort when the search contains ? and &', async () => {
    const { bearedFetch } = renderMembersHook('/?sortBy=name&sortOrder=desc', { search: 'a?b&sortBy=email' })

    await waitFor(() => expect(bearedFetch).toHaveBeenCalled())
    expect(bearedFetch).toHaveBeenCalledWith(
      'organizations/0xorg/members?page=1&limit=25&search=a%3Fb%26sortBy%3Demail&sortBy=name&sortOrder=desc'
    )
  })

  it('omits the sort params when the URL has no valid sort', async () => {
    const { bearedFetch } = renderMembersHook('/?sortBy=phone&sortOrder=desc')

    await waitFor(() => expect(bearedFetch).toHaveBeenCalled())
    expect(bearedFetch).toHaveBeenCalledWith('organizations/0xorg/members?page=1&limit=25&search=')
  })

  it('asks for a single row and ignores the sort for count-only queries', async () => {
    const { bearedFetch } = renderMembersHook('/?page=3&limit=50&sortBy=name&sortOrder=asc', { countOnly: true })

    await waitFor(() => expect(bearedFetch).toHaveBeenCalled())
    expect(bearedFetch).toHaveBeenCalledWith('organizations/0xorg/members?page=1&limit=1&search=')
  })
})

describe('useMembersCount', () => {
  it('reads the total from pagination.totalItems of a 1-item request', async () => {
    const bearedFetch = vi.fn().mockResolvedValue({ members: [{ id: '1' }], pagination: { totalItems: 4321 } })
    setAuthMock({ bearedFetch })
    setReactProvidersMock({ useOrganization: () => ({ organization: { address: '0xorg' } }) })
    const wrapper = ({ children }: { children: ReactNode }) => (
      <AllProviders queryClient={createTestQueryClient()}>
        <TestMemoryRouter initialEntries={['/']}>{children}</TestMemoryRouter>
      </AllProviders>
    )
    const { result } = renderHook(() => useMembersCount(), { wrapper })

    await waitFor(() => expect(result.current.total).toBe(4321))
    expect(bearedFetch).toHaveBeenCalledTimes(1)
    expect(bearedFetch).toHaveBeenCalledWith('organizations/0xorg/members?page=1&limit=1&search=')
  })
})

describe('usePaginatedMembers placeholder data', () => {
  it('keeps the current rows while the next page loads', async () => {
    const firstPage = { members: [{ id: '1', name: 'Ada' }], pagination: {} }
    const bearedFetch = vi
      .fn()
      .mockResolvedValueOnce(firstPage)
      .mockReturnValue(new Promise(() => {}))
    setAuthMock({ bearedFetch })
    setReactProvidersMock({ useOrganization: () => ({ organization: { address: '0xorg' } }) })
    const wrapper = ({ children }: { children: ReactNode }) => (
      <AllProviders queryClient={createTestQueryClient()}>
        <TestMemoryRouter initialEntries={['/members/1']}>{children}</TestMemoryRouter>
      </AllProviders>
    )
    const { result } = renderHook(() => ({ query: usePaginatedMembers({}), navigate: useNavigate() }), { wrapper })

    await waitFor(() => expect(result.current.query.data?.members).toEqual(firstPage.members))
    // The page is a route param in the app; useParams is empty here, so the limit stands in for "another page".
    act(() => {
      result.current.navigate('/members/1?limit=20')
    })

    await waitFor(() => expect(bearedFetch).toHaveBeenCalledTimes(2))
    expect(bearedFetch).toHaveBeenLastCalledWith('organizations/0xorg/members?page=1&limit=20&search=')
    expect(result.current.query.isPlaceholderData).toBe(true)
    expect(result.current.query.data?.members).toEqual(firstPage.members)
  })

  it('keeps the current rows while a new sort loads', async () => {
    const firstPage = { members: [{ id: '1', name: 'Ada' }], pagination: {} }
    // The second request never resolves, so the hook stays in the "loading the new sort" state.
    const bearedFetch = vi
      .fn()
      .mockResolvedValueOnce(firstPage)
      .mockReturnValue(new Promise(() => {}))
    setAuthMock({ bearedFetch })
    setReactProvidersMock({ useOrganization: () => ({ organization: { address: '0xorg' } }) })
    const queryClient = createTestQueryClient()
    const wrapper = ({ children }: { children: ReactNode }) => (
      <AllProviders queryClient={queryClient}>
        <TestMemoryRouter initialEntries={['/']}>{children}</TestMemoryRouter>
      </AllProviders>
    )
    const { result } = renderHook(() => ({ query: usePaginatedMembers({}), navigate: useNavigate() }), { wrapper })

    await waitFor(() => expect(result.current.query.data?.members).toEqual(firstPage.members))
    act(() => {
      result.current.navigate('/?sortBy=name&sortOrder=asc')
    })

    await waitFor(() => expect(bearedFetch).toHaveBeenCalledTimes(2))
    expect(result.current.query.isPlaceholderData).toBe(true)
    expect(result.current.query.data?.members).toEqual(firstPage.members)
  })

  it('does not lend its rows to another census', async () => {
    const boardRows = { members: [{ id: '1', name: 'Ada' }], pagination: {} }
    const bearedFetch = vi
      .fn()
      .mockResolvedValueOnce(boardRows)
      .mockReturnValue(new Promise(() => {}))
    setAuthMock({ bearedFetch })
    setReactProvidersMock({ useOrganization: () => ({ organization: { address: '0xorg' } }) })
    const wrapper = ({ children }: { children: ReactNode }) => (
      <AllProviders queryClient={createTestQueryClient()}>
        <TestMemoryRouter initialEntries={['/']}>{children}</TestMemoryRouter>
      </AllProviders>
    )
    // The census changes while the list is on screen, as when the rail switches to another census.
    let groupId: string | undefined = 'board'
    const { result, rerender } = renderHook(() => usePaginatedMembers({ filter: { groupId } }), { wrapper })
    await waitFor(() => expect(result.current.data?.members).toEqual(boardRows.members))

    groupId = 'volunteers'
    rerender()

    await waitFor(() => expect(bearedFetch).toHaveBeenCalledTimes(2))
    expect(result.current.isPlaceholderData).toBe(false)
    expect(result.current.data).toBeUndefined()
  })

  it('never lends another organization its rows, even when its search equals the new address', async () => {
    const orgARows = { members: [{ id: '1', name: 'Ada' }], pagination: {} }
    const bearedFetch = vi
      .fn()
      .mockResolvedValueOnce(orgARows)
      .mockReturnValue(new Promise(() => {}))
    setAuthMock({ bearedFetch })
    // The mock reads `address` on every call, so flipping it and rerendering switches the organization.
    let address = '0xa'
    setReactProvidersMock({ useOrganization: () => ({ organization: { address } }) })
    const queryClient = createTestQueryClient()
    const wrapper = ({ children }: { children: ReactNode }) => (
      <AllProviders queryClient={queryClient}>
        <TestMemoryRouter initialEntries={['/']}>{children}</TestMemoryRouter>
      </AllProviders>
    )
    // Organization A is searching for the very string that is organization B's address, so B's
    // key contains A's search term and a loose "address anywhere in the key" check would match.
    const { result, rerender } = renderHook(() => usePaginatedMembers({ search: '0xb' }), { wrapper })
    await waitFor(() => expect(result.current.data?.members).toEqual(orgARows.members))

    address = '0xb'
    rerender()

    await waitFor(() => expect(bearedFetch).toHaveBeenCalledTimes(2))
    expect(result.current.isPlaceholderData).toBe(false)
    expect(result.current.data).toBeUndefined()
  })
})

describe('useCachedMemberNames', () => {
  it('names the given members found on a cached list, and leaves out the others', () => {
    setReactProvidersMock({ useOrganization: () => ({ organization: { address: '0xorg' } }) })
    const queryClient = createTestQueryClient()
    queryClient.setQueryData(['organizations', 'members', '0xorg', 'list', 1], {
      members: [
        { id: 'm1', name: 'Ada', surname: 'Lovelace' },
        { id: 'm2', name: 'Grace', surname: '' },
        { id: 'm3', name: 'Alan', surname: 'Turing' },
      ],
    })
    const wrapper = ({ children }: { children: ReactNode }) => (
      <AllProviders queryClient={queryClient}>
        <TestMemoryRouter initialEntries={['/']}>{children}</TestMemoryRouter>
      </AllProviders>
    )
    const { result } = renderHook(() => useCachedMemberNames(['m1', 'm2', 'm9']), { wrapper })

    expect(result.current).toEqual(
      new Map([
        ['m1', 'Ada Lovelace'],
        ['m2', 'Grace'],
      ])
    )
  })
})

describe('useInvalidateMembers', () => {
  const renderInvalidate = (queryClient: QueryClient) => {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <AllProviders queryClient={queryClient}>
        <TestMemoryRouter initialEntries={['/']}>{children}</TestMemoryRouter>
      </AllProviders>
    )
    return renderHook(() => useInvalidateMembers(), { wrapper })
  }

  it('invalidates the members, the groups and the labels of the current organization, and waits for all', async () => {
    setAuthMock({ bearedFetch: vi.fn() })
    setReactProvidersMock({ useOrganization: () => ({ organization: { address: '0xorg' } }) })
    const queryClient = createTestQueryClient()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries').mockResolvedValue(undefined)
    const { result } = renderInvalidate(queryClient)

    await expect(result.current()).resolves.toEqual([undefined, undefined, undefined])

    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['organizations', 'members', '0xorg'], exact: false })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['organizations', 'groups', '0xorg'], exact: false })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['organizations', 'labels', '0xorg'], exact: false })
  })

  it('refetches an open census while its members are saved or deleted', async () => {
    setAuthMock({ bearedFetch: vi.fn() })
    setReactProvidersMock({ useOrganization: () => ({ organization: { address: '0xorg' } }) })
    const queryClient = createTestQueryClient()
    const censusFetch = vi.fn().mockResolvedValue({ members: [], pagination: {} })
    const wrapper = ({ children }: { children: ReactNode }) => (
      <AllProviders queryClient={queryClient}>
        <TestMemoryRouter initialEntries={['/']}>{children}</TestMemoryRouter>
      </AllProviders>
    )
    renderHook(
      () =>
        useQuery({
          queryKey: [...QueryKeys.organization.groups('0xorg'), 'c1', 25, 1],
          queryFn: censusFetch,
        }),
      { wrapper }
    )
    await waitFor(() => expect(censusFetch).toHaveBeenCalledTimes(1))
    const { result } = renderInvalidate(queryClient)

    await act(() => result.current())

    await waitFor(() => expect(censusFetch).toHaveBeenCalledTimes(2))
  })

  it('leaves the import job progress alone when a member is saved', async () => {
    setAuthMock({ bearedFetch: vi.fn() })
    setReactProvidersMock({ useOrganization: () => ({ organization: { address: '0xorg' } }) })
    const queryClient = createTestQueryClient()
    const censusFetch = vi.fn().mockResolvedValue({ members: [], pagination: {} })
    const progressFetch = vi.fn().mockResolvedValue({ status: 'pending' })
    const wrapper = ({ children }: { children: ReactNode }) => (
      <AllProviders queryClient={queryClient}>
        <TestMemoryRouter initialEntries={['/']}>{children}</TestMemoryRouter>
      </AllProviders>
    )
    renderHook(
      () => {
        useQuery({ queryKey: [...QueryKeys.organization.members('0xorg'), 25, 1], queryFn: censusFetch })
        useQuery({ queryKey: QueryKeys.organization.membersImportProgress('0xorg', 'job-1'), queryFn: progressFetch })
      },
      { wrapper }
    )
    await waitFor(() => expect(censusFetch).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(progressFetch).toHaveBeenCalledTimes(1))
    const { result } = renderHook(() => useRefetchMemberList(), { wrapper })

    await act(() => result.current())

    await waitFor(() => expect(censusFetch).toHaveBeenCalledTimes(2))
    expect(progressFetch).toHaveBeenCalledTimes(1)
  })
})

describe('useImportJobProgress', () => {
  const renderJobHook = (jobId?: string | null, bearedFetch = vi.fn().mockResolvedValue({ status: 'pending' })) => {
    setAuthMock({ bearedFetch })
    setReactProvidersMock({ useOrganization: () => ({ organization: { address: '0xorg' } }) })
    const wrapper = ({ children }: { children: ReactNode }) => (
      <AllProviders queryClient={createTestQueryClient()}>
        <TestMemoryRouter initialEntries={['/admin/memberbase/import']}>{children}</TestMemoryRouter>
      </AllProviders>
    )
    const { result } = renderHook(() => useImportJobProgress(jobId), { wrapper })
    return { bearedFetch, result }
  }

  it('follows the job it is given, outside the members tabs', async () => {
    const { bearedFetch } = renderJobHook('job-1')

    await waitFor(() => expect(bearedFetch).toHaveBeenCalledWith(expect.stringContaining('job-1')))
  })

  it('stays idle without a job id', async () => {
    const { bearedFetch } = renderJobHook(null)

    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(bearedFetch).not.toHaveBeenCalled()
  })

  it('retries a failed poll before it reports an error', async () => {
    const bearedFetch = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValue({ status: 'pending' })
    const { result } = renderJobHook('job-1', bearedFetch)

    await waitFor(() => expect(result.current.data).toEqual({ status: 'pending' }), { timeout: 3000 })
    expect(bearedFetch).toHaveBeenCalledTimes(2)
  })

  it('does not retry a 404: the server no longer has the job', async () => {
    const notFound = new ApiError({ error: 'job not found' }, new Response(null, { status: 404 }))
    const bearedFetch = vi.fn().mockRejectedValue(notFound)
    const { result } = renderJobHook('job-1', bearedFetch)

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(bearedFetch).toHaveBeenCalledTimes(1)
  })
})

describe('usePaginatedMembers enabled', () => {
  it('sends nothing while disabled', async () => {
    const bearedFetch = vi.fn().mockResolvedValue({ members: [], pagination: {} })
    setAuthMock({ bearedFetch })
    setReactProvidersMock({ useOrganization: () => ({ organization: { address: '0xorg' } }) })
    const wrapper = ({ children }: { children: ReactNode }) => (
      <AllProviders queryClient={createTestQueryClient()}>
        <TestMemoryRouter initialEntries={['/']}>{children}</TestMemoryRouter>
      </AllProviders>
    )
    const { result } = renderHook(() => usePaginatedMembers({ enabled: false }), { wrapper })

    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(bearedFetch).not.toHaveBeenCalled()
    expect(result.current.fetchStatus).toBe('idle')
  })
})

describe('useMembersSearch', () => {
  it('asks for the first 100 members matching the search, in the default order', async () => {
    const bearedFetch = vi.fn().mockResolvedValue({ members: [{ id: '1' }], pagination: {} })
    setAuthMock({ bearedFetch })
    setReactProvidersMock({ useOrganization: () => ({ organization: { address: '0xorg' } }) })
    const wrapper = ({ children }: { children: ReactNode }) => (
      <AllProviders queryClient={createTestQueryClient()}>
        <TestMemoryRouter initialEntries={['/?sortBy=email&sortOrder=desc']}>{children}</TestMemoryRouter>
      </AllProviders>
    )
    const { result } = renderHook(() => useMembersSearch('ada', true), { wrapper })

    await waitFor(() => expect(result.current.data?.members).toEqual([{ id: '1' }]))
    expect(bearedFetch).toHaveBeenCalledWith('organizations/0xorg/members?page=1&limit=100&search=ada')
  })

  it('sends nothing while disabled', async () => {
    const bearedFetch = vi.fn().mockResolvedValue({ members: [], pagination: {} })
    setAuthMock({ bearedFetch })
    setReactProvidersMock({ useOrganization: () => ({ organization: { address: '0xorg' } }) })
    const wrapper = ({ children }: { children: ReactNode }) => (
      <AllProviders queryClient={createTestQueryClient()}>
        <TestMemoryRouter initialEntries={['/']}>{children}</TestMemoryRouter>
      </AllProviders>
    )
    renderHook(() => useMembersSearch('ada', false), { wrapper })

    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(bearedFetch).not.toHaveBeenCalled()
  })
})

describe('memberFilterParams', () => {
  it('adds nothing for an empty filter', () => {
    expect(memberFilterParams().toString()).toBe('')
  })

  it('joins the lists with commas and leaves out the empty parts', () => {
    const params = memberFilterParams({ labels: ['a', '', 'b'], conditions: [] })
    expect(params.get('labels')).toBe('a,b')
    expect(params.has('conditions')).toBe(false)
  })

  it('sends the census as groupId and the search only when set', () => {
    expect(memberFilterParams({ groupId: 'g1', search: '' }).toString()).toBe('groupId=g1')
    expect(memberFilterParams({ search: 'ada' }).get('search')).toBe('ada')
  })

  it('sends the import filter as importId', () => {
    expect(memberFilterParams({ importId: 'imp1' }).toString()).toBe('importId=imp1')
  })
})

describe('usePaginatedMembers filter', () => {
  it('sends the filter in the URL', async () => {
    const bearedFetch = vi.fn().mockResolvedValue({ members: [], pagination: {} })
    setAuthMock({ bearedFetch })
    setReactProvidersMock({ useOrganization: () => ({ organization: { address: '0xorg' } }) })
    const wrapper = ({ children }: { children: ReactNode }) => (
      <AllProviders queryClient={createTestQueryClient()}>
        <TestMemoryRouter initialEntries={['/']}>{children}</TestMemoryRouter>
      </AllProviders>
    )
    renderHook(
      () => usePaginatedMembers({ filter: { groupId: 'g1', labels: ['l1', 'l2'], conditions: ['noEmail'] } }),
      {
        wrapper,
      }
    )

    await waitFor(() => expect(bearedFetch).toHaveBeenCalled())
    expect(bearedFetch).toHaveBeenCalledWith(
      'organizations/0xorg/members?page=1&limit=25&search=&labels=l1%2Cl2&conditions=noEmail&groupId=g1'
    )
  })
})

describe('useMembersSummary', () => {
  it('reads the counts of the members matching the filter', async () => {
    const summary = { total: 40, matching: 3, conditions: { noEmail: 1 } }
    const bearedFetch = vi.fn().mockResolvedValue(summary)
    setAuthMock({ bearedFetch })
    setReactProvidersMock({ useOrganization: () => ({ organization: { address: '0xorg' } }) })
    const wrapper = ({ children }: { children: ReactNode }) => (
      <AllProviders queryClient={createTestQueryClient()}>{children}</AllProviders>
    )
    const { result } = renderHook(() => useMembersSummary({ groupId: 'g1', labels: ['l1'] }), { wrapper })

    await waitFor(() => expect(result.current.data).toEqual(summary))
    expect(bearedFetch).toHaveBeenCalledWith('organizations/0xorg/members/summary?labels=l1&groupId=g1')
  })
})

describe('usePaginatedMembers cache', () => {
  it('keeps a separate cache entry for each filter', async () => {
    const bearedFetch = vi.fn().mockResolvedValue({ members: [], pagination: {} })
    setAuthMock({ bearedFetch })
    setReactProvidersMock({ useOrganization: () => ({ organization: { address: '0xorg' } }) })
    const queryClient = createTestQueryClient()
    const wrapper = ({ children }: { children: ReactNode }) => (
      <AllProviders queryClient={queryClient}>
        <TestMemoryRouter initialEntries={['/']}>{children}</TestMemoryRouter>
      </AllProviders>
    )
    const { rerender } = renderHook(({ labels }) => usePaginatedMembers({ filter: { labels } }), {
      wrapper,
      initialProps: { labels: ['l1'] },
    })

    await waitFor(() => expect(bearedFetch).toHaveBeenCalledTimes(1))
    rerender({ labels: ['l2'] })

    await waitFor(() => expect(bearedFetch).toHaveBeenCalledTimes(2))
    expect(bearedFetch).toHaveBeenLastCalledWith('organizations/0xorg/members?page=1&limit=25&search=&labels=l2')
    expect(queryClient.getQueryCache().findAll({ queryKey: ['organizations', 'members', '0xorg'] })).toHaveLength(2)
  })
})
