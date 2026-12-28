import { act, renderHook } from '@testing-library/react'
import type { MemberFilter } from '~src/queries/members'
import { useBulkSelection } from './useBulkSelection'

const mocks = vi.hoisted(() => ({
  table: {} as Record<string, unknown>,
  matching: 0,
  resolver: { data: undefined, isFetching: false, isError: false } as Record<string, unknown>,
  resolverEnabled: vi.fn(),
}))

vi.mock('../TableProvider', () => ({ useTable: () => mocks.table }))

vi.mock('~src/queries/members', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/members')>()
  return {
    ...actual,
    useMembersSummary: () => ({ data: { matching: mocks.matching } }),
    useResolveMemberIds: (_filter: MemberFilter, enabled: boolean) => {
      mocks.resolverEnabled(enabled)
      return mocks.resolver
    },
  }
})

const allMatching = { allMatching: true, selectedRows: [], data: [], allVisibleSelected: false }

describe('useBulkSelection', () => {
  beforeEach(() => {
    mocks.table = { ...allMatching }
    mocks.matching = 30
    mocks.resolver = { data: { ids: ['m1'], complete: true }, isFetching: false, isError: false }
    mocks.resolverEnabled.mockReset()
  })

  it('is unfiltered only without a search, census, label or condition', () => {
    const select = (filter: MemberFilter) => renderHook(() => useBulkSelection(filter)).result.current.unfiltered

    expect(select({})).toBe(true)
    expect(select({ groupId: 'c1' })).toBe(false)
    expect(select({ search: 'ada' })).toBe(false)
    expect(select({ labels: ['l1'] })).toBe(false)
    expect(select({ conditions: ['minor'] })).toBe(false)
  })

  it('is not unfiltered inside a tracked import, so its select-all never means the whole organization', () => {
    const select = (filter: MemberFilter) => renderHook(() => useBulkSelection(filter)).result.current.unfiltered

    expect(select({ importId: 'i1' })).toBe(false)
  })

  it('reads the ids of an unfiltered selection only once an action asks for them', () => {
    const { result } = renderHook(() => useBulkSelection({}))
    expect(mocks.resolverEnabled).toHaveBeenLastCalledWith(false)

    act(() => result.current.requestIds())

    expect(mocks.resolverEnabled).toHaveBeenLastCalledWith(true)
  })

  it('reads the ids of a filtered selection straight away', () => {
    renderHook(() => useBulkSelection({ search: 'ada' }))

    expect(mocks.resolverEnabled).toHaveBeenLastCalledWith(true)
  })

  it('refuses a selection the ids cannot be read for, without reading them', () => {
    mocks.matching = 5001
    const { result } = renderHook(() => useBulkSelection({ search: 'ada' }))

    expect(result.current.tooMany).toBe(true)
    expect(result.current.complete).toBe(false)
    expect(mocks.resolverEnabled).toHaveBeenLastCalledWith(false)
  })

  it('is not complete while the ids are being read, even when an earlier read was', () => {
    mocks.resolver = { data: { ids: ['m1'], complete: true }, isFetching: true, isError: false }
    const { result } = renderHook(() => useBulkSelection({ search: 'ada' }))

    expect(result.current.resolving).toBe(true)
    expect(result.current.complete).toBe(false)
  })

  it('reports a failed read, so the action waits for a retry', () => {
    mocks.resolver = { data: undefined, isFetching: false, isError: true }
    const { result } = renderHook(() => useBulkSelection({ search: 'ada' }))

    expect(result.current.failed).toBe(true)
    expect(result.current.complete).toBe(false)
  })
})
