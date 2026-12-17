import { renderHook } from '@testing-library/react'
import type { ImportJob } from '~src/queries/members'
import { AnalyticsEvents } from '~utils/analytics'
import { useImportJob } from './useImportJob'

const query = vi.hoisted(() => ({ data: undefined as ImportJob | undefined, isError: false }))
const invalidate = vi.hoisted(() => vi.fn())
const track = vi.hoisted(() => vi.fn())

vi.mock('~src/queries/members', () => ({
  useImportJobProgress: () => query,
  useInvalidateMembers: () => invalidate,
}))

vi.mock('~utils/analytics', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~utils/analytics')>()),
  trackAnalyticsEvent: track,
}))

const job = (overrides: Partial<ImportJob>): ImportJob => ({
  jobId: 'job-hook',
  type: 'org_members',
  status: 'pending',
  errors: [],
  ...overrides,
})

describe('useImportJob', () => {
  beforeEach(() => {
    query.data = undefined
    query.isError = false
    invalidate.mockReset()
    track.mockReset()
  })

  it('keeps following a job through a poll error, then settles on its completed status', () => {
    query.data = job({ result: { progress: 50 } })
    const { result, rerender } = renderHook(() => useImportJob('job-hook'))

    query.isError = true
    rerender()
    expect(result.current.lost).toBe(true)
    expect(result.current.failed).toBe(false)
    expect(result.current.pending).toBe(true)
    expect(track).not.toHaveBeenCalled()
    expect(invalidate).not.toHaveBeenCalled()

    query.isError = false
    query.data = job({ status: 'completed', result: { added: 2, total: 2, progress: 100 } })
    rerender()
    expect(result.current.completed).toBe(true)
    expect(result.current.lost).toBe(false)
    expect(track).toHaveBeenCalledTimes(1)
    expect(track).toHaveBeenCalledWith({
      name: AnalyticsEvents.MembersImportCompleted,
      props: { status: 'completed', added: 2, total: 2, error_count: 0 },
    })
    expect(invalidate).toHaveBeenCalledTimes(1)
  })
})
