import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { JobFailedError } from '@vocdoni/api-client'
import type { VotingProcessQuestion, VotingProcessResponse } from '@vocdoni/api-types'
import type { ReactNode } from 'react'
import { ApiError } from '~components/Auth/api'
import { QueryKeys } from './keys'
import { endDateErrorKind, endDateErrorRetryable, useProcessEndDateChange } from './process-end-date-change'
import { useIsStatusJobRunning } from './status-job'

// Cache writes reach the observers on a timer, which `act` does not wait for: notify at once, so each read sees its change.
notifyManager.setScheduler((callback) => callback())

const client = {
  elections: { get: vi.fn() },
  jobs: { waitFor: vi.fn() },
}
const bearedFetch = vi.fn()
const toast = vi.fn()

vi.mock('~src/providers/ApiClientProvider', () => ({ useApiClient: () => ({ client }) }))
vi.mock('~components/Auth/useAuth', () => ({ useAuth: () => ({ bearedFetch }) }))
vi.mock('~components/Toast', () => ({ useToast: () => toast }))

const END = new Date('2026-12-31T23:59:59.500Z')
const SENT = '2026-12-31T23:59:59Z'
const JOB = { url: 'processes/p1/endDate', init: { method: 'PUT', body: { endDate: SENT } } }
const openQuestion = (id: string) => ({ id, status: 'ONGOING', upstreamId: `chain-${id}` }) as VotingProcessQuestion
// Extendable as stored and as re-read, so a failure is kept for the open dialog (see the toast tests for the rest).
const stored = {
  id: 'p1',
  title: 'Team lunch',
  published: true,
  startDate: '2026-12-01T00:00:00Z',
  endDate: '2026-12-30T10:00:00Z',
  questions: [openQuestion('q1'), openQuestion('q2')],
}
const refreshed = { ...stored } as unknown as VotingProcessResponse
const RAW = 'raw backend text'
const ENDED_UNFINISHED =
  'invalid data provided: the process already ended at 2026-12-30T10:00:00Z; an ended process cannot be extended: ' +
  'a previous extension is unfinished: send endDate 2026-12-31T20:00:00Z to finish it'
const CLOSING_UNFINISHED =
  'invalid data provided: the process ends at 2026-12-31T10:00:00Z, less than 7 minutes from now; it is too close to ' +
  'its end to be extended safely: a previous extension is unfinished: send endDate 2026-12-31T20:00:00Z to finish it'

const refusal = (message: string, status = 400, code = 40037) =>
  new ApiError({ error: message, code }, { status } as Response)

/** A failed job; `allFailed` marks every question as failed, as the backend does for a job that changed nothing. */
/** A partial job: question `failedId` failed and the first question completed. */
const partialJob = (failedId: string) =>
  new JobFailedError({
    jobId: 'job-1',
    status: 'failed',
    type: 'set_process_end_date',
    result: {
      questions: [
        { questionId: 'q1', status: 'completed' },
        { questionId: failedId, status: 'failed', error: RAW },
      ],
    },
  } as never)

const jobFailed = (errors: string[], allFailed = false) =>
  new JobFailedError({
    jobId: 'job-1',
    status: 'failed',
    type: 'set_process_end_date',
    errors,
    result: {
      questions: ['q1', 'q2'].map((questionId) => ({ questionId, status: allFailed ? 'failed' : 'completed' })),
    },
  } as never)

const setup = (process: unknown = stored, dialogOpen = true) => {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false }, queries: { retry: false } } })
  queryClient.setQueryData(QueryKeys.election.process('p1'), process)
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
  const hook = renderHook(
    ({ processId, dialogOpen }: { processId: string; dialogOpen: boolean }) => ({
      end: useProcessEndDateChange(processId, dialogOpen),
      running: useIsStatusJobRunning(processId),
    }),
    { wrapper, initialProps: { processId: 'p1', dialogOpen } }
  )
  return { queryClient, wrapper, ...hook }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  bearedFetch.mockResolvedValue({ jobId: 'job-1' })
  client.jobs.waitFor.mockResolvedValue({ status: 'completed' })
  client.elections.get.mockResolvedValue(refreshed)
})

describe('useProcessEndDateChange', () => {
  it('sends the end as whole-second RFC 3339, waits for the job and writes the re-read where the page reads it', async () => {
    const { result, queryClient } = setup()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')

    const outcome = await act(() => result.current.end.change(END))

    expect(outcome).toEqual({ ok: true })
    expect(bearedFetch).toHaveBeenCalledWith(JOB.url, JOB.init)
    // Fifteen minutes plus a minute for each of the two open questions
    expect(client.jobs.waitFor).toHaveBeenCalledWith('job-1', { timeoutMs: 17 * 60_000 })
    expect(queryClient.getQueryData(QueryKeys.election.process('p1'))).toEqual(refreshed)
    expect(invalidate).toHaveBeenCalledWith({ queryKey: QueryKeys.election.results('p1') })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: QueryKeys.organization.votesAll })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: QueryKeys.organization.electionLists })
    expect(result.current.end.lastFailure).toBeUndefined()
  })

  it('runs under the status-job mutation key, so the header actions wait for it', async () => {
    let finish: (value: unknown) => void = () => undefined
    client.jobs.waitFor.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
    const { result } = setup()

    let pending: Promise<unknown> = Promise.resolve()
    act(() => {
      pending = result.current.end.change(END)
    })

    await waitFor(() => expect(result.current.running).toBe(true))
    await act(async () => {
      finish({ status: 'completed' })
      await pending
    })
    await waitFor(() => expect(result.current.running).toBe(false))
  })

  it.each([
    ['the vote already ended', 'process has already ended', 'ended'],
    ['the vote is too close to its end', 'the vote is too close to its end to be extended safely', 'closing'],
    ['the end is not later than now', 'the new end must be later than the current end date', 'tooSoon'],
    ['the vote is too long', 'process duration exceeds the limit of 90 days', 'tooLong'],
    ['the vote is no longer published', 'process is not published', 'unavailable'],
    ['the vote has no end date', 'process has no end date', 'unavailable'],
  ])('when %s it keeps the refusal and asks for another date, not a resend', async (_case, message, kind) => {
    bearedFetch.mockRejectedValueOnce(refusal(message))
    const { result } = setup()

    const outcome = await act(() => result.current.end.change(END))

    expect(outcome).toEqual({ ok: false, kind })
    expect(result.current.end.lastFailure).toEqual({ endDate: SENT, failedQuestionIds: [], kind, retryable: false })
    expect(client.jobs.waitFor).not.toHaveBeenCalled()
    expect(client.elections.get).toHaveBeenCalledWith('p1')
  })

  it('tells a busy backend apart and keeps the same end to send again', async () => {
    bearedFetch.mockRejectedValueOnce(refusal(RAW, 503, 50301))
    const { result } = setup()

    const outcome = await act(() => result.current.end.change(END))

    expect(outcome).toEqual({ ok: false, kind: 'busy' })
    expect(JSON.stringify(result.current.end.lastFailure)).not.toContain(RAW)
    expect(result.current.end.lastFailure).toEqual({
      endDate: SENT,
      failedQuestionIds: [],
      kind: 'busy',
      retryable: true,
    })
  })

  it.each([
    ['draining a dropped transaction', 50303, 'the vote is recovering a dropped transaction, retry later'],
    ['under maintenance', 50304, RAW],
  ])(
    'tells a backend %s apart, which needs minutes, and keeps the same end to send again',
    async (_case, code, text) => {
      bearedFetch.mockRejectedValueOnce(refusal(text, 503, code))
      const { result } = setup()

      const outcome = await act(() => result.current.end.change(END))

      expect(outcome).toEqual({ ok: false, kind: 'unavailableLater' })
      expect(result.current.end.lastFailure).toEqual({
        endDate: SENT,
        failedQuestionIds: [],
        kind: 'unavailableLater',
        retryable: true,
      })
    }
  )

  it('offers a first-attempt 500 as a retry, since the backend created no job', async () => {
    bearedFetch.mockRejectedValueOnce(refusal(RAW, 500, 50004))
    const { result } = setup()

    const outcome = await act(() => result.current.end.change(END))

    expect(outcome).toEqual({ ok: false, kind: 'failed' })
    expect(result.current.end.lastFailure).toEqual({
      endDate: SENT,
      failedQuestionIds: [],
      kind: 'failed',
      retryable: true,
    })
  })

  it('sends the failed end again exactly, without checking the timing again', async () => {
    bearedFetch.mockRejectedValueOnce(refusal(RAW, 503, 50303))
    const { result } = setup()
    await act(() => result.current.end.change(END))

    const outcome = await act(() => result.current.end.retry())

    expect(outcome).toEqual({ ok: true })
    expect(bearedFetch).toHaveBeenLastCalledWith(JOB.url, JOB.init)
  })

  it.each([
    ['a 500 from the backend', () => bearedFetch.mockRejectedValueOnce(refusal(RAW, 500, 50000)), 'failed'],
    ['a network error', () => bearedFetch.mockRejectedValueOnce(new TypeError('Failed to fetch')), 'other'],
    [
      'a job that never lands',
      () => client.jobs.waitFor.mockRejectedValueOnce(new Error('Timed out waiting for job job-1 after 420000ms')),
      'timeout',
    ],
  ])('keeps a retry that fails with %s retryable, for the same end', async (_case, fail, kind) => {
    bearedFetch.mockRejectedValueOnce(refusal(RAW, 503, 50303))
    const { result } = setup()
    await act(() => result.current.end.change(END))
    fail()

    const outcome = await act(() => result.current.end.retry())

    expect(outcome).toEqual({ ok: false, kind })
    expect(result.current.end.lastFailure).toEqual({ endDate: SENT, failedQuestionIds: [], kind, retryable: true })
    await act(() => result.current.end.retry())
    expect(bearedFetch).toHaveBeenLastCalledWith(JOB.url, JOB.init)
  })

  it('takes the date the backend asks for to finish an unfinished change', async () => {
    bearedFetch.mockRejectedValueOnce(refusal(CLOSING_UNFINISHED))
    const { result } = setup()

    await act(() => result.current.end.change(END))
    expect(result.current.end.lastFailure).toEqual({
      endDate: '2026-12-31T20:00:00Z',
      failedQuestionIds: [],
      kind: 'unfinished',
      retryable: true,
    })

    await act(() => result.current.end.retry())
    expect(bearedFetch).toHaveBeenLastCalledWith(JOB.url, {
      method: 'PUT',
      body: { endDate: '2026-12-31T20:00:00Z' },
    })
  })

  it('names the questions that failed in a partial job, and sends the same end again to finish them', async () => {
    client.jobs.waitFor.mockRejectedValueOnce(
      new JobFailedError({
        jobId: 'job-1',
        status: 'failed',
        type: 'set_process_end_date',
        result: {
          questions: [
            { questionId: 'q1', status: 'completed' },
            { questionId: 'q2', status: 'failed', error: RAW },
          ],
        },
      } as never)
    )
    const { result } = setup()

    const outcome = await act(() => result.current.end.change(END))
    expect(outcome).toEqual({ ok: false, kind: 'partial' })
    expect(result.current.end.lastFailure).toEqual({
      endDate: SENT,
      failedQuestionIds: ['q2'],
      kind: 'partial',
      retryable: true,
    })

    client.jobs.waitFor.mockResolvedValueOnce({ status: 'completed' })
    await act(() => result.current.end.retry())
    expect(bearedFetch).toHaveBeenLastCalledWith(JOB.url, JOB.init)
  })

  it('does not count a closed question skipped as a noOp as failed', async () => {
    client.jobs.waitFor.mockRejectedValueOnce(
      new JobFailedError({
        jobId: 'job-1',
        status: 'failed',
        type: 'set_process_end_date',
        result: { questions: [{ questionId: 'q1', status: 'completed', noOp: true, error: RAW }] },
      } as never)
    )
    const { result } = setup()

    await act(() => result.current.end.change(END))

    expect(result.current.end.lastFailure).toEqual({
      endDate: SENT,
      failedQuestionIds: [],
      kind: 'failed',
      retryable: true,
    })
  })

  it('reports a job that never lands as a timeout that leaves the date editable', async () => {
    client.jobs.waitFor.mockRejectedValueOnce(new Error('Timed out waiting for job job-1 after 420000ms'))
    const { result } = setup()

    const outcome = await act(() => result.current.end.change(END))

    expect(outcome).toEqual({ ok: false, kind: 'timeout' })
    expect(result.current.end.lastFailure).toEqual({
      endDate: SENT,
      failedQuestionIds: [],
      kind: 'timeout',
      retryable: false,
    })
  })

  it('keeps a job that changed nothing and can be resent as failed, so a resend is offered', async () => {
    client.jobs.waitFor.mockRejectedValueOnce(
      jobFailed(['could not read the election of question q1; nothing was changed: timeout'], true)
    )
    const { result } = setup()

    const outcome = await act(() => result.current.end.change(END))

    expect(outcome).toEqual({ ok: false, kind: 'failed' })
    expect(endDateErrorRetryable('failed')).toBe(true)
  })

  it('keeps a refused date as refused, which a resend cannot fix', async () => {
    client.jobs.waitFor.mockRejectedValueOnce(
      jobFailed(['question q1 already ends at 2027-01-01T00:00:00Z, after the new end date; nothing was changed'], true)
    )
    const { result } = setup()

    const outcome = await act(() => result.current.end.change(END))

    expect(outcome).toEqual({ ok: false, kind: 'refused' })
    expect(endDateErrorRetryable('refused')).toBe(false)
  })

  it('reports a job with no open question left as ended', async () => {
    client.jobs.waitFor.mockRejectedValueOnce(jobFailed(['no open question left to extend; nothing was changed'], true))
    const { result } = setup()

    const outcome = await act(() => result.current.end.change(END))

    expect(outcome).toEqual({ ok: false, kind: 'ended' })
  })

  it('says a failure as a toast that stays until closed or seven seconds', async () => {
    bearedFetch.mockRejectedValueOnce(refusal('the vote is too close to its end to be extended safely'))
    const { result } = setup(stored, false)

    await act(() => result.current.end.change(END))

    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ duration: 7000, closable: true }))
  })

  it('says a refusal as a toast and keeps no failure when the dialog is closed', async () => {
    bearedFetch.mockRejectedValueOnce(refusal('the vote is too close to its end to be extended safely'))
    const { result } = setup(stored, false)

    await act(() => result.current.end.change(END))

    expect(toast).toHaveBeenCalledTimes(1)
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'The vote is too close to its end to be extended safely.',
        type: 'error',
      })
    )
    expect(result.current.end.lastFailure).toBeUndefined()
  })

  it('says a retryable failure as a toast naming the vote, and keeps it when the dialog is closed', async () => {
    bearedFetch.mockRejectedValueOnce(refusal(RAW, 503, 50301))
    const { result } = setup(stored, false)

    await act(() => result.current.end.change(END))

    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Another change is under way. Try again in a few seconds.',
        description: 'For “Team lunch”',
        type: 'error',
      })
    )
    expect(result.current.end.lastFailure).toEqual({
      endDate: SENT,
      failedQuestionIds: [],
      kind: 'busy',
      retryable: true,
    })
  })

  it('says a failure as a toast when the organiser left the vote with the dialog open', async () => {
    let fail: (error: unknown) => void = () => undefined
    client.jobs.waitFor.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)))
    const { result, unmount } = setup()

    const sent = result.current.end.change(END)
    await waitFor(() => expect(client.jobs.waitFor).toHaveBeenCalled())
    unmount()
    fail(jobFailed(['boom']))
    await sent

    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }))
  })

  it('leaves a failure to the open dialog, without a toast', async () => {
    bearedFetch.mockRejectedValueOnce(refusal(RAW, 503, 50301))
    const { result } = setup()

    await act(() => result.current.end.change(END))

    expect(toast).not.toHaveBeenCalled()
    expect(result.current.end.lastFailure?.kind).toBe('busy')
  })

  it('says the vote ended as a toast when it ended while the dialog was open, and keeps no failure', async () => {
    client.jobs.waitFor.mockRejectedValueOnce(jobFailed(['no open question left to extend; nothing was changed'], true))
    // The re-read finds no open question: the dialog closes, so nothing is left on screen to show the failure.
    client.elections.get.mockResolvedValueOnce({ ...stored, questions: [] })
    const { result } = setup(stored, true)

    await act(() => result.current.end.change(END))

    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'The vote has already ended, so its end cannot change.', type: 'error' })
    )
    expect(result.current.end.lastFailure).toBeUndefined()
  })

  it('drops a failure when the hook moves to another vote, so its retry never sends the end to that vote', async () => {
    bearedFetch.mockRejectedValueOnce(refusal(RAW, 503, 50303))
    const { result, rerender } = setup()
    await act(() => result.current.end.change(END))
    expect(result.current.end.lastFailure?.retryable).toBe(true)

    rerender({ processId: 'p2', dialogOpen: true })

    expect(result.current.end.lastFailure).toBeUndefined()
    expect(await act(() => result.current.end.retry())).toBeUndefined()
    expect(bearedFetch).toHaveBeenCalledTimes(1)
  })

  it('clears a refusal once the next change starts, so its alert does not outlast the attempt', async () => {
    bearedFetch.mockRejectedValueOnce(refusal('the vote is too close to its end to be extended safely'))
    const { result } = setup()
    await act(() => result.current.end.change(END))
    expect(result.current.end.lastFailure?.kind).toBe('closing')
    bearedFetch.mockReturnValueOnce(new Promise(() => undefined))

    act(() => {
      void result.current.end.change(END)
    })

    await waitFor(() => expect(bearedFetch).toHaveBeenCalledTimes(2))
    expect(result.current.end.lastFailure).toBeUndefined()
  })

  it('keeps a retryable failure while its retry runs, since the retry needs its date', async () => {
    bearedFetch.mockRejectedValueOnce(refusal(RAW, 503, 50303))
    const { result } = setup()
    await act(() => result.current.end.change(END))
    const failure = result.current.end.lastFailure
    bearedFetch.mockReturnValueOnce(new Promise(() => undefined))

    act(() => {
      void result.current.end.retry()
    })

    await waitFor(() => expect(bearedFetch).toHaveBeenCalledTimes(2))
    expect(result.current.end.lastFailure).toEqual(failure)
  })

  it('reports a first-attempt timeout as information, not as an error toast', async () => {
    client.jobs.waitFor.mockRejectedValueOnce(new Error('Timed out waiting for job job-1 after 420000ms'))
    const { result } = setup(stored, false)

    await act(() => result.current.end.change(END))

    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'This is taking longer than expected. The state will update on its own.',
        type: 'info',
      })
    )
  })

  it.each([
    ['a 503 that gives up', refusal(RAW, 503, 50301)],
    ['a network error', new TypeError('Failed to fetch')],
  ])('reports a wait that gives up on %s as a timeout, since the job may still complete', async (_, error) => {
    client.jobs.waitFor.mockRejectedValueOnce(error)
    const { result } = setup(stored, false)

    await act(() => result.current.end.change(END))

    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'This is taking longer than expected. The state will update on its own.',
        type: 'info',
      })
    )
    expect(result.current.end.lastFailure).toBeUndefined()
  })

  it('keeps a failed send as a failure, not a timeout', async () => {
    bearedFetch.mockRejectedValueOnce(refusal(RAW, 503, 50301))
    const { result } = setup(stored, false)

    await act(() => result.current.end.change(END))

    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Another change is under way. Try again in a few seconds.', type: 'error' })
    )
  })

  it('keeps a retryable failure across leaving the vote, and resends the same end when the organiser comes back', async () => {
    let fail: (error: unknown) => void = () => undefined
    client.jobs.waitFor.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)))
    const { wrapper, result, unmount } = setup()
    const sent = result.current.end.change(END)
    await waitFor(() => expect(client.jobs.waitFor).toHaveBeenCalled())
    unmount()
    fail(jobFailed(['could not read the election of question q1; nothing was changed: timeout'], true))
    await sent

    const back = renderHook(() => useProcessEndDateChange('p1', false), { wrapper })
    expect(back.result.current.lastFailure).toMatchObject({ endDate: SENT, kind: 'failed', retryable: true })
    await act(() => back.result.current.retry())
    expect(bearedFetch).toHaveBeenLastCalledWith(JOB.url, JOB.init)

    const other = renderHook(() => useProcessEndDateChange('p2', false), { wrapper })
    expect(other.result.current.lastFailure).toBeUndefined()
  })

  it('says once, as information, that a change still runs when its dialog closes', async () => {
    let finish: (value: unknown) => void = () => undefined
    client.jobs.waitFor.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
    const { result, rerender } = setup(stored, true)
    let sent: Promise<unknown> = Promise.resolve()
    act(() => {
      sent = result.current.end.change(END)
    })
    await waitFor(() => expect(client.jobs.waitFor).toHaveBeenCalled())

    rerender({ processId: 'p1', dialogOpen: false })
    rerender({ processId: 'p1', dialogOpen: true })
    rerender({ processId: 'p1', dialogOpen: false })
    await act(async () => {
      finish({ status: 'completed' })
      await sent
    })

    expect(toast).toHaveBeenCalledTimes(1)
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Extending the end date. This can take a few minutes.',
        description: 'For “Team lunch”',
        type: 'info',
      })
    )
  })

  it('says nothing about a running change when the dialog closes after the change finished', async () => {
    const { result, rerender } = setup(stored, true)
    await act(() => result.current.end.change(END))

    rerender({ processId: 'p1', dialogOpen: false })

    expect(toast).not.toHaveBeenCalled()
  })

  it('falls back to the generic failure, without a vote line, when the vote can no longer be read', async () => {
    client.jobs.waitFor.mockRejectedValueOnce(partialJob('q2'))
    client.elections.get.mockRejectedValueOnce(new Error('network down'))
    const { result } = setup(null, false)

    await act(() => result.current.end.change(END))

    expect(toast).toHaveBeenCalledTimes(1)
    const [shown] = toast.mock.calls[0]
    expect(shown).toMatchObject({ title: 'The end date could not be changed. Try again.', type: 'error' })
    expect(shown.description).toBeUndefined()
  })

  it('falls back to the generic failure when no failed question can be numbered, keeping the vote line', async () => {
    client.jobs.waitFor.mockRejectedValueOnce(partialJob('q9'))
    const { result } = setup(stored, false)

    await act(() => result.current.end.change(END))

    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'The end date could not be changed. Try again.',
        description: 'For “Team lunch”',
        type: 'error',
      })
    )
  })

  it('keeps the failure until it is reset', async () => {
    bearedFetch.mockRejectedValueOnce(refusal(RAW, 503, 50303))
    const { result } = setup()
    await act(() => result.current.end.change(END))

    act(() => result.current.end.reset())

    expect(result.current.end.lastFailure).toBeUndefined()
  })
})

describe('endDateErrorKind', () => {
  it.each([
    [refusal(RAW, 503, 50301), 'busy'],
    [refusal('the org is locked by another change, retry in 10 seconds', 503, 50303), 'busy'],
    [refusal('the vote is recovering a dropped transaction, retry later', 503, 50303), 'unavailableLater'],
    [refusal(RAW, 503, 50303), 'busy'],
    [refusal(RAW, 503, 50304), 'unavailableLater'],
    [refusal(RAW, 500, 50004), 'failed'],
    [refusal(RAW, 409, 40905), 'busy'],
    [refusal(RAW, 409, 40901), 'other'],
    [refusal('process has already ended'), 'ended'],
    [refusal('process has no open (READY or PAUSED) published questions to extend'), 'ended'],
    [refusal('process is not published'), 'unavailable'],
    [refusal('process has no end date'), 'unavailable'],
    [jobFailed(['no open question left to extend; nothing was changed'], true), 'ended'],
    [jobFailed(['could not read the election of question q1; nothing was changed: boom'], true), 'failed'],
    [
      jobFailed(
        [
          'question q1 ends at 2026-12-31T20:00:00Z, too soon to extend safely; nothing was changed; send the same endDate again in a minute',
        ],
        true
      ),
      'failed',
    ],
    [
      jobFailed(['question q1 ends at 2026-12-31T20:00:00Z, too soon to extend safely; nothing was changed'], true),
      'closing',
    ],
    [
      jobFailed(['question q1 ended at 2026-12-31T20:00:00Z, too soon to extend safely; nothing was changed'], true),
      'closing',
    ],
    [
      jobFailed(['endDate 2027-01-01T00:00:00Z is too soon to extend 2 questions safely; nothing was changed'], true),
      'refused',
    ],
    [jobFailed(['question q1: the new end is out of range (at most 90 days); nothing was changed'], true), 'refused'],
    [jobFailed([RAW], true), 'partial'],
    [refusal('the vote is too close to its end to be extended safely'), 'closing'],
    [refusal('the new end must be later than the current end date'), 'tooSoon'],
    [refusal('process duration exceeds the limit of 90 days'), 'tooLong'],
    [refusal(ENDED_UNFINISHED), 'unfinished'],
    [refusal(CLOSING_UNFINISHED), 'unfinished'],
    [refusal('something else the backend says'), 'other'],
    [new Error('Timed out waiting for job job-1 after 300000ms'), 'timeout'],
    [new JobFailedError({ jobId: 'j', status: 'failed' } as never), 'failed'],
    [new TypeError('Failed to fetch'), 'other'],
  ])('maps %# to its organiser kind', (error, kind) => {
    expect(endDateErrorKind(error)).toBe(kind)
  })
})

describe('endDateErrorRetryable', () => {
  it.each([
    ['busy', true],
    ['unfinished', true],
    ['partial', true],
    ['failed', true],
    ['timeout', false],
    ['other', false],
    ['refused', false],
    ['ended', false],
    ['closing', false],
    ['tooSoon', false],
    ['tooLong', false],
    ['unavailable', false],
    ['unavailableLater', true],
  ] as const)('%s is retryable: %s', (kind, retryable) => {
    expect(endDateErrorRetryable(kind)).toBe(retryable)
  })
})
