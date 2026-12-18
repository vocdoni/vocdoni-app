import { renderHook, waitFor } from '@testing-library/react'
import { getAuthMock, setAuthMock, setReactProvidersMock } from '~src/test-utils-react-providers-mock'
import { AllProviders, mockUseOrganization } from '~src/test-utils'
import { RESOLVE_MAX_PAGES, useAddMembers, useEditMember, useImportJobProgress, useResolveMemberIds } from './members'

// Explicit file-level mock so renderHook sees the stubbed useAuth; the setup-file
// global mock is picked up by render() wrappers but not by bare renderHook calls.
vi.mock('~components/Auth/useAuth', () => ({
  useAuth: () => getAuthMock(),
}))

describe('useImportJobProgress', () => {
  it('is disabled and does not fetch when organization is null', () => {
    // organization stays null (default mock); query must not fire
    const { result } = renderHook(() => useImportJobProgress('job-1'), {
      wrapper: AllProviders,
    })

    expect(result.current.fetchStatus).toBe('idle')
    expect(result.current.data).toBeUndefined()
  })

  it('is enabled when organization and jobId are both set', async () => {
    const bearedFetch = vi.fn().mockResolvedValue({ jobId: 'job-1', type: 'org_members', status: 'completed' })
    setAuthMock({ bearedFetch })
    setReactProvidersMock({
      useOrganization: () => mockUseOrganization({ organization: { address: '0xabc' } }),
    })

    const { result } = renderHook(() => useImportJobProgress('job-1'), {
      wrapper: AllProviders,
    })

    await waitFor(() => expect(result.current.data).toBeDefined())
    expect(bearedFetch).toHaveBeenCalled()
  })
})

describe('useAddMembers', () => {
  it('rejects with "No organization loaded" and never calls bearedFetch when organization is null', async () => {
    const bearedFetch = vi.fn()
    setAuthMock({ bearedFetch })

    const { result } = renderHook(() => useAddMembers(), { wrapper: AllProviders })

    await expect(result.current.mutateAsync({ members: [] })).rejects.toThrow('No organization loaded')
    expect(bearedFetch).not.toHaveBeenCalled()
  })

  it('posts to the correct URL when organization is set', async () => {
    const bearedFetch = vi.fn().mockResolvedValue({ count: 1 })
    setAuthMock({ bearedFetch })
    setReactProvidersMock({
      useOrganization: () => mockUseOrganization({ organization: { address: '0xorg' } }),
    })

    const { result } = renderHook(() => useAddMembers(false), { wrapper: AllProviders })
    await result.current.mutateAsync({ members: [{ name: 'Test' }] })

    expect(bearedFetch).toHaveBeenCalledWith(
      expect.stringContaining('organizations/0xorg/members?async=false'),
      expect.any(Object)
    )
  })

  it('sends the label ids with the members', async () => {
    const bearedFetch = vi.fn().mockResolvedValue({ count: 1, memberIds: ['m1'] })
    setAuthMock({ bearedFetch })
    setReactProvidersMock({
      useOrganization: () => mockUseOrganization({ organization: { address: '0xorg' } }),
    })

    const { result } = renderHook(() => useAddMembers(), { wrapper: AllProviders })
    await result.current.mutateAsync({ members: [{ name: 'Test' }], labels: ['l1'] })

    expect(bearedFetch).toHaveBeenCalledWith(expect.any(String), {
      body: { members: [{ name: 'Test' }], labels: ['l1'] },
      method: 'POST',
    })
  })

  it('posts to the async URL when isAsync is true', async () => {
    const bearedFetch = vi.fn().mockResolvedValue({ count: 1, jobId: 'j1' })
    setAuthMock({ bearedFetch })
    setReactProvidersMock({
      useOrganization: () => mockUseOrganization({ organization: { address: '0xorg' } }),
    })

    const { result } = renderHook(() => useAddMembers(true), { wrapper: AllProviders })
    await result.current.mutateAsync({ members: [] })

    expect(bearedFetch).toHaveBeenCalledWith(
      expect.stringContaining('organizations/0xorg/members?async=true'),
      expect.any(Object)
    )
  })
})

describe('useResolveMemberIds', () => {
  const page = (ids: string[], nextPage: number | null) => ({
    members: ids.map((id) => ({ id })),
    pagination: { totalItems: 0, previousPage: null, currentPage: 0, nextPage, lastPage: 0 },
  })

  const setupOrg = (bearedFetch: ReturnType<typeof vi.fn>) => {
    setAuthMock({ bearedFetch })
    setReactProvidersMock({
      useOrganization: () => mockUseOrganization({ organization: { address: '0xorg' } }),
    })
  }

  it('reads every page of the filter and returns the ids of all of them', async () => {
    const bearedFetch = vi
      .fn()
      .mockResolvedValueOnce(page(['m1', 'm2'], 2))
      .mockResolvedValueOnce(page(['m3'], null))
    setupOrg(bearedFetch)

    const { result } = renderHook(() => useResolveMemberIds({ labels: ['l1'] }, true), { wrapper: AllProviders })

    await waitFor(() => expect(result.current.data).toEqual({ ids: ['m1', 'm2', 'm3'], complete: true }))
    expect(bearedFetch).toHaveBeenNthCalledWith(1, 'organizations/0xorg/members?labels=l1&page=1&limit=100')
    expect(bearedFetch).toHaveBeenNthCalledWith(2, 'organizations/0xorg/members?labels=l1&page=2&limit=100')
  })

  it('sends the labels a member must not carry as notLabels', async () => {
    const bearedFetch = vi.fn().mockResolvedValue(page(['m1'], null))
    setupOrg(bearedFetch)

    const { result } = renderHook(() => useResolveMemberIds({ notLabels: ['l1'] }, true), { wrapper: AllProviders })

    await waitFor(() => expect(result.current.data).toEqual({ ids: ['m1'], complete: true }))
    expect(bearedFetch).toHaveBeenCalledWith('organizations/0xorg/members?notLabels=l1&page=1&limit=100')
  })

  it('stops at the page cap and says the selection is incomplete', async () => {
    const bearedFetch = vi.fn().mockResolvedValue(page(['m'], 2))
    setupOrg(bearedFetch)

    const { result } = renderHook(() => useResolveMemberIds({}, true), { wrapper: AllProviders })

    await waitFor(() => expect(result.current.data?.complete).toBe(false))
    expect(bearedFetch).toHaveBeenCalledTimes(RESOLVE_MAX_PAGES)
    expect(result.current.data?.ids).toHaveLength(RESOLVE_MAX_PAGES)
  })
})

describe('useEditMember', () => {
  it('rejects with "No organization loaded" when organization is null', async () => {
    const bearedFetch = vi.fn()
    setAuthMock({ bearedFetch })

    const { result } = renderHook(() => useEditMember(), { wrapper: AllProviders })

    await expect(result.current.mutateAsync({ id: 'm1' })).rejects.toThrow('No organization loaded')
    expect(bearedFetch).not.toHaveBeenCalled()
  })
})
