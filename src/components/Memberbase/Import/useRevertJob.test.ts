import { act, renderHook } from '@testing-library/react'
import { ApiError } from '~components/Auth/api'
import type { ImportRecord } from '~queries/member-imports'
import type { ImportJob } from '~queries/members'
import { type RevertState, useRevertJob } from './useRevertJob'

const mocks = vi.hoisted(() => ({
  revert: {
    data: undefined as { jobId: string } | undefined,
    error: null as unknown,
    isPending: false,
    submittedAt: 1,
    mutate: vi.fn(),
  },
  record: {
    data: undefined as Partial<ImportRecord> | undefined,
    isError: false,
    refetch: vi.fn(() => Promise.resolve()),
  },
  job: { data: undefined as ImportJob | undefined, isError: false },
  invalidate: vi.fn(),
}))

vi.mock('~queries/member-imports', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~queries/member-imports')>()),
  useRevertImport: () => mocks.revert,
  useImportRecord: () => mocks.record,
}))

vi.mock('~queries/members', () => ({
  useImportJobProgress: () => mocks.job,
  useInvalidateMembers: () => mocks.invalidate,
}))

const apiError = (code: number, data?: unknown) => new ApiError({ error: 'refused', code, data })

const job = (overrides: Partial<ImportJob>): ImportJob => ({
  jobId: 'undo-1',
  type: 'org_members_import_revert',
  status: 'pending',
  errors: [],
  ...overrides,
})

// Renders the hook and lets the record read that follows an error land
const renderRead = async () => {
  const view = renderHook(() => useRevertJob('imp1'))
  await act(async () => {})
  return view
}

// A record read that lands when the test says so
const holdRead = () => {
  let land = () => {}
  mocks.record.refetch.mockImplementationOnce(() => new Promise<void>((resolve) => (land = resolve)))
  return () => act(async () => land())
}

describe('useRevertJob', () => {
  beforeEach(() => {
    mocks.revert.data = undefined
    mocks.revert.error = null
    mocks.revert.isPending = false
    mocks.revert.mutate.mockReset()
    mocks.record.data = { status: 'completed' }
    mocks.record.isError = false
    mocks.record.refetch.mockClear()
    mocks.revert.submittedAt = 1
    mocks.job.data = undefined
    mocks.job.isError = false
    mocks.invalidate.mockReset()
  })

  it('starts the undo of the import', () => {
    const { result } = renderHook(() => useRevertJob('imp1'))
    expect(result.current.state).toEqual({ status: 'idle' })

    result.current.start()
    expect(mocks.revert.mutate).toHaveBeenCalledWith('imp1')
  })

  it('does not start a second undo while one is pending', () => {
    mocks.revert.isPending = true
    renderHook(() => useRevertJob('imp1')).result.current.start()
    expect(mocks.revert.mutate).not.toHaveBeenCalled()

    mocks.revert.isPending = false
    mocks.revert.data = { jobId: 'undo-1' }
    mocks.job.data = job({ status: 'pending' })
    renderHook(() => useRevertJob('imp1')).result.current.start()
    expect(mocks.revert.mutate).not.toHaveBeenCalled()
  })

  it('does not start without an import', () => {
    const { result } = renderHook(() => useRevertJob(null))
    result.current.start()
    expect(mocks.revert.mutate).not.toHaveBeenCalled()
  })

  it('is pending while the undo is posted and while its job runs', () => {
    mocks.revert.isPending = true
    expect(renderHook(() => useRevertJob('imp1')).result.current.state).toEqual({ status: 'pending' })

    mocks.revert.isPending = false
    mocks.revert.data = { jobId: 'undo-1' }
    mocks.job.data = job({ status: 'pending' })
    expect(renderHook(() => useRevertJob('imp1')).result.current.state).toEqual({ status: 'pending' })
  })

  it('ends as done with what the job removed and restored, and refreshes the members and the record', () => {
    mocks.revert.data = { jobId: 'undo-1' }
    mocks.job.data = job({ status: 'completed', result: { removed: 3, restored: 1 } })

    const { result, rerender } = renderHook(() => useRevertJob('imp1'))
    expect(result.current.state).toEqual({ status: 'done', removed: 3, restored: 1 })
    expect(mocks.invalidate).toHaveBeenCalledTimes(1)
    expect(mocks.record.refetch).toHaveBeenCalledTimes(1)

    rerender()
    expect(mocks.invalidate).toHaveBeenCalledTimes(1)
    expect(mocks.record.refetch).toHaveBeenCalledTimes(1)
  })

  it('ends as failed, and offers a retry when the record says revertFailed', () => {
    mocks.revert.data = { jobId: 'undo-1' }
    mocks.job.data = job({ status: 'failed' })
    mocks.record.data = { status: 'revertFailed', revertibleUntil: new Date().toISOString() }

    expect(renderHook(() => useRevertJob('imp1')).result.current.state).toEqual({ status: 'failed', canRetry: true })
  })

  it('reads the outcome of a lost undo from the job the record names', async () => {
    mocks.revert.error = new Error('network down')
    mocks.record.data = { status: 'reverted', revertJobId: 'undo-1' }
    mocks.job.data = job({ status: 'completed', result: { removed: 4 } })

    expect((await renderRead()).result.current.state).toEqual({ status: 'done', removed: 4 })
  })

  it('reports a lost undo as done with unknown details when the job it names cannot be read', async () => {
    mocks.revert.error = new Error('network down')
    mocks.record.data = { status: 'reverted', revertJobId: 'undo-1' }
    mocks.job.isError = true

    expect((await renderRead()).result.current.state).toEqual({ status: 'done', unknown: true })
  })

  it('reports a note that is not a kept member as other errors, with no kept members', () => {
    mocks.revert.data = { jobId: 'undo-1' }
    mocks.job.data = job({
      status: 'completed',
      result: { removed: 1 },
      errors: ['question q1: could not load the process'],
    })

    expect(renderHook(() => useRevertJob('imp1')).result.current.state).toEqual({
      status: 'done',
      removed: 1,
      otherErrors: true,
    })
  })

  it('reports kept members and other errors together', () => {
    mocks.revert.data = { jobId: 'undo-1' }
    mocks.job.data = job({
      status: 'completed',
      result: { removed: 1 },
      errors: [
        'member m1 was edited after the import, is signed for in an ongoing vote, or would duplicate a census voter, and was left as it is',
        'question q1: could not load the process',
      ],
    })

    expect(renderHook(() => useRevertJob('imp1')).result.current.state).toEqual({
      status: 'done',
      removed: 1,
      keptMembers: ['m1'],
      otherErrors: true,
    })
  })

  it('ends as done with the members the undo left as they are, from the job errors', () => {
    mocks.revert.data = { jobId: 'undo-1' }
    mocks.job.data = job({
      status: 'completed',
      result: { removed: 2 },
      errors: [
        'member m1 was edited after the import, is signed for in an ongoing vote, or would duplicate a census voter, and was left as it is',
        'member m2 was edited after the import, is signed for in an ongoing vote, or would duplicate a census voter, and was left as it is',
      ],
    })

    expect(renderHook(() => useRevertJob('imp1')).result.current.state).toEqual({
      status: 'done',
      removed: 2,
      restored: undefined,
      keptMembers: ['m1', 'm2'],
    })
  })

  it('offers a retry on a fresh mount when the record says revertFailed', () => {
    mocks.revert.data = undefined
    mocks.record.data = { status: 'revertFailed', revertibleUntil: new Date().toISOString() }

    expect(renderHook(() => useRevertJob('imp1')).result.current.state).toEqual({ status: 'failed', canRetry: true })
  })

  describe('the retry deadline of a failed undo', () => {
    const DAY_MS = 24 * 60 * 60 * 1000
    // The backend keeps a failed undo retryable for ImportChangeRetention (7d) after the window's end
    const CHANGE_RETENTION_MS = 7 * DAY_MS
    const windowEndedAgo = (ms: number) => new Date(Date.now() - ms).toISOString()

    it('offers the retry just inside the deadline', () => {
      mocks.record.data = { status: 'revertFailed', revertibleUntil: windowEndedAgo(CHANGE_RETENTION_MS - 60_000) }
      expect(renderHook(() => useRevertJob('imp1')).result.current.state).toEqual({ status: 'failed', canRetry: true })
    })

    it('expires the undo just past the deadline, with no retry', () => {
      mocks.record.data = { status: 'revertFailed', revertibleUntil: windowEndedAgo(CHANGE_RETENTION_MS + 60_000) }
      expect(renderHook(() => useRevertJob('imp1')).result.current.state).toEqual({ status: 'expired' })
    })

    it('expires the undo on an attempt made after the deadline, too', () => {
      mocks.revert.data = { jobId: 'undo-1' }
      mocks.job.data = job({ status: 'failed' })
      mocks.record.data = { status: 'revertFailed', revertibleUntil: windowEndedAgo(CHANGE_RETENTION_MS + 60_000) }
      expect(renderHook(() => useRevertJob('imp1')).result.current.state).toEqual({ status: 'expired' })
    })
  })

  it('ends as failed without a retry when the record is not revertFailed', () => {
    mocks.revert.data = { jobId: 'undo-1' }
    mocks.job.data = job({ status: 'failed' })
    mocks.record.data = { status: 'completed' }

    expect(renderHook(() => useRevertJob('imp1')).result.current.state).toEqual({ status: 'failed', canRetry: false })
  })

  it.each([
    [40911, { kind: 'notRevertible' }],
    [40912, { kind: 'pastWindow' }],
    [40173, { kind: 'signedFor' }],
    [50302, { kind: 'busy' }],
  ])('ends as refused for error %i', async (code, refusal) => {
    mocks.revert.error = apiError(code)
    expect((await renderRead()).result.current.state).toEqual({ status: 'refused', refusal })
  })

  it.each([
    [40173, { kind: 'signedFor' }],
    [50302, { kind: 'busy' }],
    [40914, { kind: 'busy' }],
  ])('refuses error %i on a revertFailed record, and keeps the retry offered', async (code, refusal) => {
    mocks.revert.error = apiError(code)
    mocks.record.data = { status: 'revertFailed', revertibleUntil: new Date().toISOString() }
    expect((await renderRead()).result.current.state).toEqual({ status: 'refused', refusal, canRetry: true })
  })

  it('refuses a clearing refusal on a revertFailed record past the retry deadline, with no retry', async () => {
    mocks.revert.error = apiError(40173)
    mocks.record.data = {
      status: 'revertFailed',
      revertibleUntil: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString(),
    }
    expect((await renderRead()).result.current.state).toEqual({ status: 'refused', refusal: { kind: 'signedFor' } })
  })

  it('keeps the members edited since the import in a refusal', async () => {
    mocks.revert.error = apiError(40913, { memberIds: ['m1', 'm2'] })
    expect((await renderRead()).result.current.state).toEqual({
      status: 'refused',
      refusal: { kind: 'memberEdited', memberIds: ['m1', 'm2'] },
    })
  })

  it.each<[string | undefined, RevertState]>([
    ['reverted', { status: 'done', unknown: true }],
    ['revertFailed', { status: 'failed', canRetry: true }],
    ['reverting', { status: 'pending' }],
    ['running', { status: 'pending' }],
    ['completed', { status: 'unconfirmed' }],
    [undefined, { status: 'unconfirmed' }],
  ])('settles from the record when the job poll fails and the record is %s', (recordStatus, expected) => {
    mocks.revert.data = { jobId: 'undo-1' }
    mocks.job.isError = true
    mocks.job.data = job({ status: 'pending' })
    mocks.record.data = recordStatus
      ? { status: recordStatus as ImportRecord['status'], revertibleUntil: new Date().toISOString() }
      : undefined

    expect(renderHook(() => useRevertJob('imp1')).result.current.state).toEqual(expected)
  })

  it('reports an error that is not a refusal as a failure that can be retried', async () => {
    mocks.revert.error = new Error('network down')
    expect((await renderRead()).result.current.state).toEqual({ status: 'failed', canRetry: true })
  })

  it('stays pending until the record is read after the error', async () => {
    const land = holdRead()
    mocks.revert.error = apiError(40911)
    const { result } = renderHook(() => useRevertJob('imp1'))
    expect(result.current.state).toEqual({ status: 'pending' })

    await land()
    expect(result.current.state).toEqual({ status: 'refused', refusal: { kind: 'notRevertible' } })
  })

  it('waits for the new read even when the record query was already in error', async () => {
    const land = holdRead()
    mocks.record.isError = true
    mocks.revert.error = new Error('network down')
    const { result } = renderHook(() => useRevertJob('imp1'))
    expect(result.current.state).toEqual({ status: 'pending' })

    mocks.record.data = { status: 'reverted' }
    mocks.record.isError = false
    await land()
    expect(result.current.state).toEqual({ status: 'done', unknown: true })
  })

  it('decides from the kept record when the read after the error fails', async () => {
    mocks.record.isError = true
    mocks.revert.error = new Error('network down')
    expect((await renderRead()).result.current.state).toEqual({ status: 'failed', canRetry: true })
  })

  it.each<[number | 'network', string, RevertState]>([
    ['network', 'reverting', { status: 'pending' }],
    [40911, 'reverting', { status: 'pending' }],
    [40911, 'reverted', { status: 'done', unknown: true }],
    [40911, 'revertFailed', { status: 'failed', canRetry: true }],
    [40911, 'completed', { status: 'refused', refusal: { kind: 'notRevertible' } }],
  ])('reads the record behind error %s when the record is %s', async (code, recordStatus, expected) => {
    mocks.revert.error = code === 'network' ? new Error('network down') : apiError(code)
    mocks.record.data = { status: recordStatus as ImportRecord['status'], revertibleUntil: new Date().toISOString() }
    expect((await renderRead()).result.current.state).toEqual(expected)
  })

  it('follows an undo the record shows as running until it ends', async () => {
    mocks.revert.error = new Error('network down')
    mocks.record.data = { status: 'reverting' }
    const { result, rerender } = await renderRead()

    mocks.record.data = { status: 'reverted' }
    rerender()
    expect(result.current.state).toEqual({ status: 'done', unknown: true })
  })

  it('refetches the record once when the undo errors', async () => {
    mocks.revert.error = apiError(40911)
    const { rerender } = await renderRead()
    rerender()
    expect(mocks.record.refetch).toHaveBeenCalledTimes(1)
  })

  it('does not take a settled outcome back to pending on a later record read', async () => {
    mocks.revert.error = new Error('network down')
    const { result, rerender } = await renderRead()

    mocks.record.data = { status: 'reverting' }
    rerender()
    expect(result.current.state).toEqual({ status: 'failed', canRetry: true })
  })

  it('decides a retry from a read of its own, and refreshes the members again only then', async () => {
    mocks.revert.error = new Error('network down')
    const { result, rerender } = await renderRead()
    expect(mocks.invalidate).toHaveBeenCalledTimes(1)

    mocks.revert.submittedAt = 2
    mocks.revert.error = null
    mocks.revert.isPending = true
    rerender()
    expect(result.current.state).toEqual({ status: 'pending' })

    const land = holdRead()
    mocks.revert.isPending = false
    mocks.revert.error = apiError(40911)
    rerender()
    expect(result.current.state).toEqual({ status: 'pending' })
    expect(mocks.invalidate).toHaveBeenCalledTimes(1)

    mocks.record.data = { status: 'reverted' }
    await land()
    expect(result.current.state).toEqual({ status: 'done', unknown: true })
    expect(mocks.invalidate).toHaveBeenCalledTimes(2)
  })

  it('is unconfirmed when the job poll fails and the record query errors', () => {
    mocks.revert.data = { jobId: 'undo-1' }
    mocks.job.isError = true
    mocks.job.data = job({ status: 'pending' })
    mocks.record.data = { status: 'reverting' }
    mocks.record.isError = true

    expect(renderHook(() => useRevertJob('imp1')).result.current.state).toEqual({ status: 'unconfirmed' })
  })
})
