import { act, renderHook, waitFor } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { ApiError } from '~components/Auth/api'
import { AllProviders, createTestQueryClient } from '~src/test-utils'
import { getAuthMock, setAuthMock, setReactProvidersMock } from '~src/test-utils-react-providers-mock'
import { QueryKeys } from '~src/queries/keys'
import { useInvalidateMembers } from '~src/queries/members'
import {
  revertErrorKind,
  useCheckMembers,
  useDropReviewItems,
  useFetchMemberDuplicates,
  useImportMembers,
  useImportRecord,
  useMemberDuplicates,
  useNextMemberNumber,
  useResolveReviewItem,
  useReviewCount,
  useReviewQueue,
  useRevertImport,
} from './member-imports'

vi.mock('~components/Auth/useAuth', () => ({
  useAuth: () => getAuthMock(),
}))

const setup = (bearedFetch = vi.fn().mockResolvedValue({})) => {
  setAuthMock({ bearedFetch })
  setReactProvidersMock({ useOrganization: () => ({ organization: { address: '0xorg' } }) })
  const queryClient = createTestQueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => createElement(AllProviders, { queryClient, children })
  return { bearedFetch, queryClient, wrapper }
}

const apiError = (code: number, data?: unknown) => new ApiError({ error: 'refused', code, data })

describe('useCheckMembers', () => {
  it('posts the members and labels to the dry run and returns the rows in request order', async () => {
    const response = {
      summary: { total: 1, new: 1, changed: 0, unchanged: 0, review: 0 },
      rows: [{ status: 'new' }],
    }
    const { bearedFetch, wrapper } = setup(vi.fn().mockResolvedValue(response))
    const { result } = renderHook(() => useCheckMembers(), { wrapper })

    let checked
    await act(async () => {
      checked = await result.current.mutateAsync({ members: [{ name: 'Ana' }], labels: ['l1'] })
    })
    expect(bearedFetch).toHaveBeenCalledWith('organizations/0xorg/members/import/check', {
      method: 'POST',
      body: { members: [{ name: 'Ana' }], labels: ['l1'] },
    })
    expect(checked).toEqual(response)
  })
})

describe('useImportMembers', () => {
  it('posts a tracked upsert queued for review, with the source name and labels', async () => {
    const response = { jobId: 'job1', importId: 'imp1' }
    const { bearedFetch, wrapper } = setup(vi.fn().mockResolvedValue(response))
    const { result } = renderHook(() => useImportMembers(), { wrapper })

    let imported
    await act(async () => {
      imported = await result.current.mutateAsync({
        members: [{ name: 'Ana', email: 'ana@example.com' }],
        labels: ['l1'],
        source: { name: 'members.csv' },
      })
    })
    expect(bearedFetch).toHaveBeenCalledWith('organizations/0xorg/members', {
      method: 'POST',
      body: {
        members: [{ name: 'Ana', email: 'ana@example.com' }],
        labels: ['l1'],
        source: { name: 'members.csv' },
        mode: 'upsert',
        review: 'queue',
      },
    })
    expect(imported).toEqual(response)
  })
})

describe('useImportRecord', () => {
  it('reads the record of the import', async () => {
    const record = { id: 'imp1', jobId: 'job1', status: 'completed' }
    const { bearedFetch, wrapper } = setup(vi.fn().mockResolvedValue(record))
    const { result } = renderHook(() => useImportRecord('imp1'), { wrapper })

    await waitFor(() => expect(result.current.data).toEqual(record))
    expect(bearedFetch).toHaveBeenCalledWith('organizations/0xorg/members/imports/imp1')
  })

  it('does not read without an import id', () => {
    const { bearedFetch, wrapper } = setup()
    renderHook(() => useImportRecord(null), { wrapper })

    expect(bearedFetch).not.toHaveBeenCalled()
  })
})

describe('useRevertImport', () => {
  it('posts the undo of the import with no body and returns the undo job', async () => {
    const { bearedFetch, wrapper } = setup(vi.fn().mockResolvedValue({ jobId: 'undo1' }))
    const { result } = renderHook(() => useRevertImport(), { wrapper })

    let reverted
    await act(async () => {
      reverted = await result.current.mutateAsync('imp1')
    })
    expect(bearedFetch).toHaveBeenCalledWith('organizations/0xorg/members/imports/imp1/revert', { method: 'POST' })
    expect(reverted).toEqual({ jobId: 'undo1' })
  })

  it('refetches the import record once the undo is accepted', async () => {
    const bearedFetch = vi.fn(async (url: string, options?: { method?: string }) =>
      options?.method === 'POST' ? { jobId: 'undo1' } : { id: 'imp1', status: 'completed' }
    )
    const { wrapper } = setup(bearedFetch)
    const { result } = renderHook(() => ({ record: useImportRecord('imp1'), revert: useRevertImport() }), { wrapper })
    await waitFor(() => expect(result.current.record.data?.status).toBe('completed'))
    const readsBefore = bearedFetch.mock.calls.filter(
      ([url]) => url === 'organizations/0xorg/members/imports/imp1'
    ).length

    await act(() => result.current.revert.mutateAsync('imp1'))
    await waitFor(() =>
      expect(
        bearedFetch.mock.calls.filter(([url]) => url === 'organizations/0xorg/members/imports/imp1').length
      ).toBeGreaterThan(readsBefore)
    )
  })
})

describe('review queue', () => {
  it('reads one page of the queue, narrowed to an import when given', async () => {
    const { bearedFetch, wrapper } = setup(vi.fn().mockResolvedValue({ items: [], pagination: {} }))
    const { result } = renderHook(() => useReviewQueue({ importId: 'imp1', page: 2, limit: 25 }), { wrapper })

    await waitFor(() => expect(result.current.data).toBeDefined())
    expect(bearedFetch).toHaveBeenCalledWith('organizations/0xorg/members/review?page=2&limit=25&importId=imp1')
  })

  it('reads the whole queue size from a single-item page', async () => {
    const { bearedFetch, wrapper } = setup(
      vi.fn().mockResolvedValue({ items: [], pagination: { totalItems: 7, currentPage: 1, lastPage: 7 } })
    )
    const { result } = renderHook(() => useReviewCount(), { wrapper })

    await waitFor(() => expect(result.current.total).toBe(7))
    expect(bearedFetch).toHaveBeenCalledWith('organizations/0xorg/members/review?page=1&limit=1')
  })

  it('answers a page past the last one with no items and the first page pagination', async () => {
    const firstPage = { items: [{ id: 'x' }], pagination: { totalItems: 30, currentPage: 1, lastPage: 2 } }
    const bearedFetch = vi.fn().mockRejectedValueOnce(apiError(40010)).mockResolvedValueOnce(firstPage)
    const { wrapper } = setup(bearedFetch)
    const { result } = renderHook(() => useReviewQueue({ importId: 'imp1', page: 3, limit: 25 }), { wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toEqual({ items: [], pagination: firstPage.pagination })
    expect(bearedFetch).toHaveBeenCalledTimes(2)
    expect(bearedFetch).toHaveBeenNthCalledWith(1, 'organizations/0xorg/members/review?page=3&limit=25&importId=imp1')
    expect(bearedFetch).toHaveBeenNthCalledWith(2, 'organizations/0xorg/members/review?page=1&limit=25&importId=imp1')
  })

  it('does not look for another first page when page 1 is malformed', async () => {
    const bearedFetch = vi.fn().mockRejectedValue(apiError(40010))
    const { queryClient, wrapper } = setup(bearedFetch)
    queryClient.setDefaultOptions({ queries: { retry: false } })
    const { result } = renderHook(() => useReviewQueue({ page: 1, limit: 25 }), { wrapper })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(bearedFetch).toHaveBeenCalledTimes(1)
  })

  it('does not look for another first page on other errors', async () => {
    const bearedFetch = vi.fn().mockRejectedValue(apiError(40001))
    const { queryClient, wrapper } = setup(bearedFetch)
    queryClient.setDefaultOptions({ queries: { retry: false } })
    const { result } = renderHook(() => useReviewQueue({ page: 3, limit: 25 }), { wrapper })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(bearedFetch).toHaveBeenCalledTimes(1)
  })

  it('moves on from a resolved item without waiting for the queue to refetch', async () => {
    const bearedFetch = vi
      .fn()
      .mockImplementation((url: string) =>
        url.endsWith('/resolve') ? Promise.resolve({ id: 'm1', censusJobIds: [], errors: [] }) : new Promise(() => {})
      )
    const { wrapper } = setup(bearedFetch)
    renderHook(() => useReviewQueue({ page: 1, limit: 25 }), { wrapper })
    const { result } = renderHook(() => useResolveReviewItem(), { wrapper })
    const onSuccess = vi.fn()

    act(() => result.current.mutate({ itemId: 'item1', resolution: { action: 'create' } }, { onSuccess }))
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1))
  })

  it('resolves an item as an update with the member it matches', async () => {
    const { bearedFetch, wrapper } = setup(vi.fn().mockResolvedValue({ id: 'm1', censusJobIds: [], errors: [] }))
    const { result } = renderHook(() => useResolveReviewItem(), { wrapper })

    await act(() => result.current.mutateAsync({ itemId: 'item1', resolution: { action: 'update', memberId: 'm1' } }))
    expect(bearedFetch).toHaveBeenCalledWith('organizations/0xorg/members/review/item1/resolve', {
      method: 'POST',
      body: { action: 'update', memberId: 'm1' },
    })
  })

  it('resolves an item as a new member', async () => {
    const { bearedFetch, wrapper } = setup(vi.fn().mockResolvedValue({ id: 'm2', censusJobIds: [], errors: [] }))
    const { result } = renderHook(() => useResolveReviewItem(), { wrapper })

    await act(() => result.current.mutateAsync({ itemId: 'item1', resolution: { action: 'create' } }))
    expect(bearedFetch).toHaveBeenCalledWith('organizations/0xorg/members/review/item1/resolve', {
      method: 'POST',
      body: { action: 'create' },
    })
  })

  it('drops the queued items by id', async () => {
    const { bearedFetch, wrapper } = setup(vi.fn().mockResolvedValue({ count: 2 }))
    const { result } = renderHook(() => useDropReviewItems(), { wrapper })

    let dropped
    await act(async () => {
      dropped = await result.current.mutateAsync({ ids: ['item1', 'item2'] })
    })
    expect(bearedFetch).toHaveBeenCalledWith('organizations/0xorg/members/review', {
      method: 'DELETE',
      body: { ids: ['item1', 'item2'] },
    })
    expect(dropped).toEqual({ count: 2 })
  })

  it('moves on from dropped items without waiting for the queue to refetch', async () => {
    const bearedFetch = vi
      .fn()
      .mockImplementation((url: string) =>
        url === 'organizations/0xorg/members/review' ? Promise.resolve({ count: 2 }) : new Promise(() => {})
      )
    const { wrapper } = setup(bearedFetch)
    renderHook(() => useReviewQueue({ page: 1, limit: 25 }), { wrapper })
    const { result } = renderHook(() => useDropReviewItems(), { wrapper })
    const onSuccess = vi.fn()

    act(() => result.current.mutate({ ids: ['item1', 'item2'] }, { onSuccess }))
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1))
  })

  it('marks the queue stale with the members when they change', async () => {
    const { queryClient, wrapper } = setup()
    const queueKey = [...QueryKeys.organization.membersReview('0xorg'), null, 1, 25]
    queryClient.setQueryData(queueKey, { items: [], pagination: {} })
    const { result } = renderHook(() => useInvalidateMembers(), { wrapper })

    await act(() => result.current())
    expect(queryClient.getQueryState(queueKey)?.isInvalidated).toBe(true)
  })
})

describe('member number and duplicates', () => {
  it('reads the next free member number', async () => {
    const { bearedFetch, wrapper } = setup(vi.fn().mockResolvedValue({ memberNumber: '0341' }))
    const { result } = renderHook(() => useNextMemberNumber(), { wrapper })

    await waitFor(() => expect(result.current.data).toEqual({ memberNumber: '0341' }))
    expect(bearedFetch).toHaveBeenCalledWith('organizations/0xorg/members/next-number')
  })

  it('posts the lookup and returns the duplicates it finds', async () => {
    const response = { duplicates: [{ member: { id: 'm1', memberNumber: '7' }, matchedBy: ['email'] }] }
    const { bearedFetch, wrapper } = setup(vi.fn().mockResolvedValue(response))
    const lookup = { id: 'm9', email: 'ana@example.com' }
    const { result } = renderHook(() => useMemberDuplicates(lookup), { wrapper })

    await waitFor(() => expect(result.current.data).toEqual(response))
    expect(bearedFetch).toHaveBeenCalledWith('organizations/0xorg/members/duplicates', {
      method: 'POST',
      body: lookup,
    })
  })

  it('does not look up while disabled', () => {
    const { bearedFetch, wrapper } = setup()
    renderHook(() => useMemberDuplicates({ email: 'ana@example.com' }, false), { wrapper })

    expect(bearedFetch).not.toHaveBeenCalled()
  })

  it('looks up again on every save, not from the cache of the one before', async () => {
    const bearedFetch = vi.fn().mockResolvedValue({ duplicates: [] })
    const { queryClient, wrapper } = setup(bearedFetch)
    // The app's default: a cached answer stays fresh for 30 s
    queryClient.setDefaultOptions({ queries: { staleTime: 30_000 } })
    const { result } = renderHook(() => useFetchMemberDuplicates(), { wrapper })

    await result.current({ memberNumber: '0341' })
    await result.current({ memberNumber: '0341' })

    expect(bearedFetch).toHaveBeenCalledTimes(2)
  })
})

describe('revertErrorKind', () => {
  it('maps a refused undo to its kind', () => {
    expect(revertErrorKind(apiError(40911))).toEqual({ kind: 'notRevertible' })
    expect(revertErrorKind(apiError(40912))).toEqual({ kind: 'pastWindow' })
    expect(revertErrorKind(apiError(40173))).toEqual({ kind: 'signedFor' })
    expect(revertErrorKind(apiError(50302))).toEqual({ kind: 'busy' })
    expect(revertErrorKind(apiError(40914))).toEqual({ kind: 'busy' })
  })

  it('keeps the ids of the members edited since the import', () => {
    expect(revertErrorKind(apiError(40913, { memberIds: ['m1', 'm2'] }))).toEqual({
      kind: 'memberEdited',
      memberIds: ['m1', 'm2'],
    })
    expect(revertErrorKind(apiError(40913))).toEqual({ kind: 'memberEdited', memberIds: [] })
  })

  it('returns undefined for any other error', () => {
    expect(revertErrorKind(apiError(40189))).toBeUndefined()
    expect(revertErrorKind(new Error('network down'))).toBeUndefined()
  })
})
