import { createElement, type ReactNode } from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AllProviders, createTestQueryClient } from '~src/test-utils'
import { getAuthMock, setAuthMock, setReactProvidersMock } from '~src/test-utils-react-providers-mock'
import {
  getNextGroupsPageParam,
  useAllGroups,
  useDuplicateGroup,
  useGroupMembers,
  useUpdateGroup,
  withMembersCount,
} from './groups'

vi.mock('~components/Auth/useAuth', () => ({
  useAuth: () => getAuthMock(),
}))

describe('getNextGroupsPageParam', () => {
  it('returns next page when current page is less than last page', () => {
    const nextPage = getNextGroupsPageParam({
      groups: [],
      pagination: {
        totalItems: 7,
        previousPage: null,
        currentPage: 1,
        nextPage: 2,
        lastPage: 2,
      },
    })

    expect(nextPage).toBe(2)
  })

  it('returns undefined when current page is the last page', () => {
    const nextPage = getNextGroupsPageParam({
      groups: [],
      pagination: {
        totalItems: 7,
        previousPage: 1,
        currentPage: 2,
        nextPage: null,
        lastPage: 2,
      },
    })

    expect(nextPage).toBeUndefined()
  })
})

describe('withMembersCount', () => {
  it('counts an ordinary group from its member ids, which is all the single-group endpoint sends', () => {
    expect(withMembersCount({ id: 'g', title: 'Board', memberIds: ['a', 'b'] } as never).membersCount).toBe(2)
  })

  it('keeps the count the auto group comes with', () => {
    expect(withMembersCount({ id: 'g', title: 'All', isAutoGroup: true, membersCount: 9 } as never).membersCount).toBe(
      9
    )
  })
})

describe('useGroupMembers', () => {
  const setup = () => {
    const rows = { members: [{ id: '1' }], pagination: {} }
    const bearedFetch = vi
      .fn()
      .mockResolvedValueOnce(rows)
      .mockReturnValue(new Promise(() => {}))
    setAuthMock({ bearedFetch })
    setReactProvidersMock({ useOrganization: () => ({ organization: { address: '0xorg' } }) })
    const queryClient = createTestQueryClient()
    const wrapper = ({ children }: { children: ReactNode }) => createElement(AllProviders, { queryClient, children })
    return { rows, bearedFetch, wrapper }
  }

  it('keeps the previous rows while the next page loads', async () => {
    const { rows, bearedFetch, wrapper } = setup()
    const { result, rerender } = renderHook(({ page }) => useGroupMembers('g1', page, true), {
      wrapper,
      initialProps: { page: 1 },
    })
    await waitFor(() => expect(result.current.data).toBeDefined())

    rerender({ page: 2 })

    await waitFor(() => expect(bearedFetch).toHaveBeenCalledTimes(2))
    expect(bearedFetch).toHaveBeenLastCalledWith(expect.stringContaining('page=2'))
    expect(result.current.isPlaceholderData).toBe(true)
    expect(result.current.data).toEqual(expect.objectContaining({ members: rows.members }))
  })

  it('does not lend its rows to another group', async () => {
    const { bearedFetch, wrapper } = setup()
    const { result, rerender } = renderHook(({ id }) => useGroupMembers(id, 1, true), {
      wrapper,
      initialProps: { id: 'g1' },
    })
    await waitFor(() => expect(result.current.data).toBeDefined())

    rerender({ id: 'g2' })

    await waitFor(() => expect(bearedFetch).toHaveBeenCalledTimes(2))
    expect(result.current.isPlaceholderData).toBe(false)
    expect(result.current.data).toBeUndefined()
  })
})

describe('group hooks against the API', () => {
  const setup = (bearedFetch: ReturnType<typeof vi.fn>) => {
    setAuthMock({ bearedFetch })
    setReactProvidersMock({ useOrganization: () => ({ organization: { address: '0xorg' } }) })
    const queryClient = createTestQueryClient()
    const wrapper = ({ children }: { children: ReactNode }) => createElement(AllProviders, { queryClient, children })
    return { wrapper }
  }

  it('requests the members of a group one page at a time, with the page size in the URL', async () => {
    const bearedFetch = vi.fn().mockResolvedValue({ members: [], pagination: {} })
    const { wrapper } = setup(bearedFetch)
    renderHook(() => useGroupMembers('g1', 1, true), { wrapper })

    await waitFor(() => expect(bearedFetch).toHaveBeenCalledTimes(1))
    expect(bearedFetch).toHaveBeenCalledWith('organizations/0xorg/groups/g1/members?page=1&limit=25')
  })

  it('fetches every page of the groups and splits the auto group from the censuses', async () => {
    const page = (currentPage: number, groups: object[]) => ({
      groups,
      pagination: { totalItems: 3, previousPage: null, currentPage, nextPage: null, lastPage: 2 },
    })
    const bearedFetch = vi.fn(async (url: string) =>
      url.endsWith('page=2&limit=100')
        ? page(2, [{ id: 'b', title: 'Board' }])
        : page(1, [
            { id: 'all', title: 'All members', isAutoGroup: true },
            { id: 'a', title: 'Assembly' },
          ])
    )
    const { wrapper } = setup(bearedFetch)
    const { result } = renderHook(() => useAllGroups(), { wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(bearedFetch).toHaveBeenCalledTimes(2)
    expect(result.current.data?.censuses.map((census) => census.id)).toEqual(['a', 'b'])
    expect(result.current.data?.autoGroup?.id).toBe('all')
  })

  it('sends only the title when a census is renamed', async () => {
    const bearedFetch = vi.fn().mockResolvedValue(undefined)
    const { wrapper } = setup(bearedFetch)
    const { result } = renderHook(() => useUpdateGroup(), { wrapper })

    await act(() => result.current.mutateAsync({ groupId: 'g1', body: { title: 'Renamed' } }))
    expect(bearedFetch).toHaveBeenLastCalledWith('organizations/0xorg/groups/g1', {
      method: 'PUT',
      body: { title: 'Renamed' },
    })
  })

  it('duplicates a census by creating a new one with the same member ids', async () => {
    const bearedFetch = vi
      .fn()
      .mockResolvedValueOnce({ id: 'src', title: 'Board', memberIds: ['m1', 'm2'] })
      .mockResolvedValueOnce({ id: 'new' })
    const { wrapper } = setup(bearedFetch)
    const { result } = renderHook(() => useDuplicateGroup(), { wrapper })

    let id: string | undefined
    await act(async () => {
      id = await result.current.mutateAsync({ groupId: 'src', title: 'Board (2)' })
    })
    expect(id).toBe('new')
    expect(bearedFetch).toHaveBeenLastCalledWith('organizations/0xorg/groups', {
      method: 'POST',
      body: { title: 'Board (2)', memberIDs: ['m1', 'm2'] },
    })
  })

  it('refuses to duplicate a group that does not send its member ids', async () => {
    const bearedFetch = vi.fn().mockResolvedValueOnce({ id: 'all', title: 'All members', membersCount: 9 })
    const { wrapper } = setup(bearedFetch)
    const { result } = renderHook(() => useDuplicateGroup(), { wrapper })

    await act(async () => {
      await expect(result.current.mutateAsync({ groupId: 'all', title: 'Duplicate' })).rejects.toThrow()
    })
    expect(bearedFetch).toHaveBeenCalledTimes(1)
  })
})
