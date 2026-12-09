import { useMutation, useQueryClient } from '@tanstack/react-query'
import { JobFailedError } from '@vocdoni/api-client'
import type { JobStatusResponse, VotingProcessResponse } from '@vocdoni/api-types'
import { useState } from 'react'
import { ApiEndpoints, ApiError, getApiErrorMessage } from '~components/Auth/api'
import { useAuth } from '~components/Auth/useAuth'
import { useApiClient } from '~src/providers/ApiClientProvider'
import { openQuestionCount, PER_QUESTION_MS, toRfc3339Seconds } from '~utils/end-date-extension'
import { QueryKeys } from './keys'

export type EndDateErrorKind =
  | 'busy'
  | 'ended'
  | 'closing'
  | 'tooSoon'
  | 'tooLong'
  | 'unfinished'
  | 'changed'
  | 'unavailable'
  | 'partial'
  | 'failed'
  | 'refused'
  | 'timeout'
  | 'other'

/**
 * What a failed change leaves for the organiser: the end to send again, the questions it did not finish, and whether
 * a resend can finish it.
 */
export type EndDateFailure = {
  endDate: string
  failedQuestionIds: string[]
  kind: EndDateErrorKind
  retryable: boolean
}

type EndDateChangeOutcome = { ok: true } | { ok: false; kind: EndDateErrorKind }

// A job's base allowance, on top of about a minute per open question.
const WAIT_BASE_MS = 5 * 60_000

const failedQuestionIds = (job: JobStatusResponse | undefined) =>
  (job?.result?.questions ?? []).filter((entry) => entry.status === 'failed').map((entry) => entry.questionId)

// The backend tells its refusals apart by the message, all with one error code.
const UNFINISHED = /send endDate (\S+) to finish it/
// Failed jobs of the endpoint: the end moved under the request, or no question could change at all.
const CHANGED_MEANWHILE = /end date changed to \S+ since this request was validated/
const NOTHING_CHANGED = /nothing was changed/
const NO_OPEN_QUESTION = /no open question left to extend/
// Only these nothing-changed refusals are cleared by sending the same end again; the rest need another date.
const RESENDABLE = /send the same endDate again|could not read the election/

/**
 * Maps a failed change to the message the organiser reads. A question skipped as closed is `completed` with `noOp`, so
 * only `failed` counts as a failed question.
 */
export const endDateErrorKind = (error: unknown): EndDateErrorKind => {
  if (error instanceof JobFailedError) {
    if (CHANGED_MEANWHILE.test(error.message)) return 'changed'
    if (NO_OPEN_QUESTION.test(error.message)) return 'ended'
    if (NOTHING_CHANGED.test(error.message)) return RESENDABLE.test(error.message) ? 'failed' : 'refused'
    return failedQuestionIds(error.job).length ? 'partial' : 'failed'
  }
  if (error instanceof ApiError) {
    if (error.response?.status === 503) return 'busy'
    const message = getApiErrorMessage(error) ?? ''
    // Tested first: the timing refusal that names an unfinished change also says the process ended or is closing.
    if (UNFINISHED.test(message)) return 'unfinished'
    if (/already ended|no open \(READY or PAUSED\) published questions/.test(message)) return 'ended'
    if (/process is not published|process has no end date/.test(message)) return 'unavailable'
    if (/too close to its end to be extended safely/.test(message)) return 'closing'
    if (/must be later than the current end date/.test(message)) return 'tooSoon'
    if (/duration exceeds the limit/.test(message)) return 'tooLong'
    return 'other'
  }
  if (error instanceof Error && error.message.startsWith('Timed out waiting for job')) return 'timeout'
  return 'other'
}

// Only these are finished by sending the same end again: a refusal of the date needs another date. A timeout or an
// unknown error is not retryable on its own; a retry that hits one stays retryable (see the mutation).
const RETRYABLE: ReadonlySet<EndDateErrorKind> = new Set(['busy', 'unfinished', 'partial', 'failed'])

export const endDateErrorRetryable = (kind: EndDateErrorKind) => RETRYABLE.has(kind)

/** The end the backend asks for to finish an earlier change, which may differ from the one the organiser typed. */
const unfinishedEndDate = (error: unknown) => {
  if (!(error instanceof ApiError)) return undefined
  return getApiErrorMessage(error)?.match(UNFINISHED)?.[1]
}

/**
 * The one way the vote screens change the end date: send it, wait for its job, then re-read the process whatever the
 * outcome. The failure stays in memory until reset, so a retry survives the dialog closing.
 */
export const useProcessEndDateChange = (processId: string | undefined) => {
  const { client } = useApiClient()
  const { bearedFetch } = useAuth()
  const queryClient = useQueryClient()
  const [lastFailure, setLastFailure] = useState<EndDateFailure>()
  const processKey = QueryKeys.election.process(processId)

  const mutation = useMutation<EndDateChangeOutcome, never, { endDate: string; retrying: boolean }>({
    mutationKey: QueryKeys.process.endDateChange(processId),
    mutationFn: async ({ endDate, retrying }) => {
      if (!processId) return { ok: false, kind: 'other' }
      // A poll that left before the change must not land after it.
      await queryClient.cancelQueries({ queryKey: processKey })
      const process = queryClient.getQueryData<VotingProcessResponse>(processKey)
      const timeoutMs = WAIT_BASE_MS + PER_QUESTION_MS * (process ? openQuestionCount(process) : 0)
      let outcome: EndDateChangeOutcome
      try {
        const { jobId } = await bearedFetch<{ jobId: string }>(
          ApiEndpoints.ProcessEndDate.replace('{processId}', processId),
          { method: 'PUT', body: { endDate } }
        )
        await client.jobs.waitFor(jobId, { timeoutMs })
        outcome = { ok: true }
      } catch (error) {
        const kind = endDateErrorKind(error)
        if (kind === 'other') console.error('End date change failed', error)
        const failed = error instanceof JobFailedError ? failedQuestionIds(error.job) : []
        // A Save of the same end is refused while the window is open, so a failed retry stays retryable.
        const retryable = endDateErrorRetryable(kind) || (retrying && (kind === 'other' || kind === 'timeout'))
        setLastFailure({ endDate: unfinishedEndDate(error) ?? endDate, failedQuestionIds: failed, kind, retryable })
        outcome = { ok: false, kind }
      }
      try {
        const refreshed = await client.elections.get(processId)
        await queryClient.cancelQueries({ queryKey: processKey })
        queryClient.setQueryData(processKey, refreshed)
      } catch {
        // The page's own poll catches up; a failed re-read must not hide the change's outcome.
      }
      void queryClient.invalidateQueries({ queryKey: QueryKeys.election.results(processId) })
      void queryClient.invalidateQueries({ queryKey: QueryKeys.organization.votesAll })
      void queryClient.invalidateQueries({ queryKey: QueryKeys.organization.electionLists })
      return outcome
    },
  })

  return {
    change: (date: Date) => mutation.mutateAsync({ endDate: toRfc3339Seconds(date), retrying: false }),
    /** Sends the failed end again, exactly as it was sent (or as the backend asked for it). */
    retry: async () => {
      if (!lastFailure) return undefined
      return mutation.mutateAsync({ endDate: lastFailure.endDate, retrying: lastFailure.retryable })
    },
    pending: mutation.isPending,
    lastFailure,
    reset: () => setLastFailure(undefined),
  }
}

export type EndDateChange = ReturnType<typeof useProcessEndDateChange>
