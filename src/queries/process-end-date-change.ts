import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { JobFailedError } from '@vocdoni/api-client'
import type { JobStatusResponse, VotingProcessResponse } from '@vocdoni/api-types'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useNumberList } from '~components/Actions/vote-questions'
import { ApiEndpoints, ApiError, getApiErrorMessage } from '~components/Auth/api'
import { useAuth } from '~components/Auth/useAuth'
import { useToast } from '~components/Toast'
import { MaxProcessDurationDays } from '~constants'
import { useVoteText } from '~i18n/use-vote-text'
import { useApiClient } from '~src/providers/ApiClientProvider'
import {
  type EndDateProblem,
  extensionBounds,
  MIN_LEAD_MS,
  openQuestionCount,
  PER_QUESTION_MS,
  toRfc3339Seconds,
} from '~utils/end-date-extension'
import { QueryKeys } from './keys'

export type EndDateErrorKind =
  | 'busy'
  | 'ended'
  | 'closing'
  | 'tooSoon'
  | 'tooLong'
  | 'unfinished'
  | 'unavailable'
  | 'unavailableLater'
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

// The backend fails a dropped transaction after about 15 minutes, so a job is waited for at least that long.
const WAIT_BASE_MS = 15 * 60_000

const failedQuestionIds = (job: JobStatusResponse | undefined) =>
  (job?.result?.questions ?? []).filter((entry) => entry.status === 'failed').map((entry) => entry.questionId)

// The backend tells its refusals apart by the message, all with one error code.
const UNFINISHED = /send endDate (\S+) to finish it/
// Failed jobs of the endpoint: no question could change at all, or a question is too close to its end.
const NOTHING_CHANGED = /nothing was changed/
const NO_OPEN_QUESTION = /no open question left to extend/
const TOO_SOON = /too soon to extend safely/
// Only these nothing-changed refusals are cleared by sending the same end again; the rest need another date.
const RESENDABLE = /send the same endDate again|could not read the election/

// The 503 of a dropped transaction being drained, which can take up to 30 minutes.
const DRAIN = /recovering a dropped transaction/

/**
 * Maps a failed change to the message the organiser reads. A question skipped as closed is `completed` with `noOp`, so
 * only `failed` counts as a failed question.
 */
export const endDateErrorKind = (error: unknown): EndDateErrorKind => {
  if (error instanceof JobFailedError) {
    if (NO_OPEN_QUESTION.test(error.message)) return 'ended'
    if (NOTHING_CHANGED.test(error.message)) {
      if (RESENDABLE.test(error.message)) return 'failed'
      return TOO_SOON.test(error.message) ? 'closing' : 'refused'
    }
    return failedQuestionIds(error.job).length ? 'partial' : 'failed'
  }
  if (error instanceof ApiError) {
    const status = error.response?.status
    const message = getApiErrorMessage(error) ?? ''
    // 50304 is maintenance; 50303 is a short org lock, or the drain of a dropped transaction that takes minutes.
    if (status === 503 && error.apiError?.code === 50304) return 'unavailableLater'
    if (status === 503 && error.apiError?.code === 50303 && DRAIN.test(message)) return 'unavailableLater'
    if (status === 503) return 'busy'
    // 409 40905: an earlier change for the same question is still pending, so the same send works in a few seconds.
    if (status === 409 && error.apiError?.code === 40905) return 'busy'
    // A 500 is answered before any job is created, so the same send is safe to make again.
    if (status === 500) return 'failed'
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
const RETRYABLE: ReadonlySet<EndDateErrorKind> = new Set([
  'busy',
  'unavailableLater',
  'unfinished',
  'partial',
  'failed',
])

export const endDateErrorRetryable = (kind: EndDateErrorKind) => RETRYABLE.has(kind)

/** The end the backend asks for to finish an earlier change, which may differ from the one the organiser typed. */
const unfinishedEndDate = (error: unknown) => {
  if (!(error instanceof ApiError)) return undefined
  return getApiErrorMessage(error)?.match(UNFINISHED)?.[1]
}

/**
 * The organiser's words for a failure or a refused date, never the backend's text. `failure` and `process` only name
 * the questions a partial failure left and tell a retry apart from a first attempt.
 */
export const useEndDateErrorMessage = () => {
  const { t } = useTranslation()
  const list = useNumberList()

  return (
    kind: EndDateErrorKind | EndDateProblem,
    failure?: EndDateFailure,
    process?: VotingProcessResponse
  ): string => {
    const failedQuestions = (process?.questions ?? [])
      .map((question, index) => ({ question, number: index + 1 }))
      .filter(({ question }) => failure?.failedQuestionIds.includes(question.id))

    // Without a numbered question there is nothing to name, so the generic sentence stands in for a partial failure.
    const shown = kind === 'partial' && !failedQuestions.length ? 'failed' : kind
    switch (shown) {
      case 'busy':
        return t('votes.manage.error.busy', {
          defaultValue: 'Another change is under way. Try again in a few seconds.',
        })
      case 'timeout':
        return t('votes.manage.error.timeout', {
          defaultValue: 'This is taking longer than expected. The state will update on its own.',
        })
      case 'unavailable':
        return t('votes.extend.error.unavailable', {
          defaultValue: 'This vote can no longer change its end date.',
        })
      case 'ended':
        return t('votes.extend.error.ended', { defaultValue: 'The vote has already ended, so its end cannot change.' })
      case 'closing':
        return t('votes.extend.error.closing', {
          defaultValue: 'The vote is too close to its end to be extended safely.',
        })
      case 'tooSoon':
        return t('votes.extend.error.too_soon', {
          defaultValue: 'The new end must be at least {{minutes}} minutes after the current one.',
          minutes: MIN_LEAD_MS / 60_000,
        })
      case 'tooLong':
        return t('votes.extend.error.too_long', {
          defaultValue: 'The vote can run for {{days}} days from its start at most.',
          days: MaxProcessDurationDays,
        })
      case 'invalid':
        return t('votes.extend.error.invalid_date', { defaultValue: 'Enter a valid date and time.' })
      case 'unfinished':
        return t('votes.extend.error.unfinished', {
          defaultValue: 'An earlier change did not finish. Try again to finish it.',
        })
      case 'unavailableLater':
        return t('votes.extend.error.unavailable_later', {
          defaultValue: 'The service is busy finishing other changes. Try again in a few minutes.',
        })
      case 'partial':
        return t('votes.extend.error.partial', {
          defaultValue_one: 'Question {{numbers}} could not be extended. Try again to finish it.',
          defaultValue_other: 'Questions {{numbers}} could not be extended. Try again to finish them.',
          count: failedQuestions.length,
          numbers: list(failedQuestions),
        })
      case 'failed':
        return t('votes.extend.error.failed', { defaultValue: 'The end date could not be changed. Try again.' })
      case 'refused':
        return t('votes.extend.error.refused', {
          defaultValue: 'The end date could not be changed. Choose another end and try again.',
        })
      case 'other':
        // A retry keeps its failed end in the form, and reloading would drop it: so it says to try again.
        return failure?.retryable
          ? t('votes.extend.error.failed', { defaultValue: 'The end date could not be changed. Try again.' })
          : t('votes.error.other', { defaultValue: 'Something went wrong. Reload the page and try again.' })
    }
  }
}

/** The vote's "For “title”" line of a toast, or none for a vote that cannot be read any more. */
const useForVoteDescription = () => {
  const { t } = useTranslation()
  const { text } = useVoteText()
  return (process: VotingProcessResponse | undefined) => {
    const title = text(process?.title)
    return title ? t('votes.extend.for_vote', { defaultValue: 'For “{{title}}”', title }) : undefined
  }
}

/**
 * The one way the vote screens change the end date: send it, wait for its job, then re-read the process whatever the
 * outcome. A failure the open dialog cannot show is told as a toast, and one a resend can finish stays in the query
 * cache until reset, so a retry survives leaving the vote.
 */
export const useProcessEndDateChange = (processId: string | undefined, dialogOpen: boolean) => {
  const { client } = useApiClient()
  const { bearedFetch } = useAuth()
  const queryClient = useQueryClient()
  const toast = useToast()
  const message = useEndDateErrorMessage()
  const { t } = useTranslation()
  const forVote = useForVoteDescription()
  const processKey = QueryKeys.election.process(processId)
  // Keyed per vote, so a retry never sends one vote's end to another; kept in the cache, so it outlives the menu.
  const failureKey = QueryKeys.process.endDateFailure(processId)
  const { data: storedFailure } = useQuery<EndDateFailure | null>({
    queryKey: failureKey,
    // Only the change writes it: the query never fetches, and it is not collected while the organiser is elsewhere.
    queryFn: () => null,
    enabled: false,
    gcTime: Infinity,
    staleTime: Infinity,
  })
  const lastFailure = storedFailure ?? undefined
  const setLastFailure = (failure: EndDateFailure | null) => queryClient.setQueryData(failureKey, failure)
  // A job ends long after the call that started it, so the dialog's state is read from a ref when it does.
  const dialogOpenRef = useRef(dialogOpen)
  useEffect(() => {
    dialogOpenRef.current = dialogOpen
  }, [dialogOpen])
  // Once the menu unmounts (the organiser left the vote) no dialog can show the outcome, so it is toasted.
  useEffect(
    () => () => {
      dialogOpenRef.current = false
    },
    []
  )
  // The dialog can close while a change runs, which takes minutes: one notice says so, the outcome follows.
  const noticeDueRef = useRef(false)
  useEffect(() => {
    if (dialogOpen || !noticeDueRef.current) return
    noticeDueRef.current = false
    toast({
      title: t('votes.extend.running', { defaultValue: 'Extending the end date. This can take a few minutes.' }),
      description: forVote(queryClient.getQueryData<VotingProcessResponse>(processKey)),
      type: 'info',
    })
  }, [dialogOpen])

  const mutation = useMutation<EndDateChangeOutcome, never, { endDate: string; retrying: boolean }>({
    mutationKey: QueryKeys.process.endDateChange(processId),
    onMutate: () => {
      noticeDueRef.current = true
    },
    onSettled: () => {
      noticeDueRef.current = false
    },
    mutationFn: async ({ endDate, retrying }) => {
      if (!processId) return { ok: false, kind: 'other' }
      // A failure a resend cannot finish is over once the next change starts; a retryable one waits for its retry.
      if (!queryClient.getQueryData<EndDateFailure | null>(failureKey)?.retryable) setLastFailure(null)
      // A poll that left before the change must not land after it.
      await queryClient.cancelQueries({ queryKey: processKey })
      const process = queryClient.getQueryData<VotingProcessResponse>(processKey)
      const timeoutMs = WAIT_BASE_MS + PER_QUESTION_MS * (process ? openQuestionCount(process) : 0)
      let outcome: EndDateChangeOutcome
      let failure: EndDateFailure | undefined
      let sent = false
      try {
        const { jobId } = await bearedFetch<{ jobId: string }>(
          ApiEndpoints.ProcessEndDate.replace('{processId}', processId),
          { method: 'PUT', body: { endDate } }
        )
        sent = true
        await client.jobs.waitFor(jobId, { timeoutMs })
        outcome = { ok: true }
      } catch (error) {
        // A wait that gives up (a 503 or a network error after failing polls) leaves the job running, as a timeout does.
        const kind = sent && !(error instanceof JobFailedError) ? 'timeout' : endDateErrorKind(error)
        if (kind === 'other') console.error('End date change failed', error)
        const failed = error instanceof JobFailedError ? failedQuestionIds(error.job) : []
        // Once the window has closed the form's timing check refuses any Save; while it is open, a repeat of the
        // stored end is a no-op the backend accepts, so a failed retry stays retryable.
        const retryable = endDateErrorRetryable(kind) || (retrying && (kind === 'other' || kind === 'timeout'))
        failure = { endDate: unfinishedEndDate(error) ?? endDate, failedQuestionIds: failed, kind, retryable }
        outcome = { ok: false, kind }
      }
      try {
        const refreshed = await client.elections.get(processId)
        await queryClient.cancelQueries({ queryKey: processKey })
        queryClient.setQueryData(processKey, refreshed)
      } catch {
        // The page's own poll catches up; a failed re-read must not hide the change's outcome.
      }
      if (failure) {
        const current = queryClient.getQueryData<VotingProcessResponse>(processKey)
        // The dialog is shown only while the vote can still be extended: a vote that ended meanwhile closes it.
        const shown = dialogOpenRef.current && !!current && !!extensionBounds(current)
        setLastFailure(failure.retryable || shown ? failure : null)
        // A timeout only says the state will update on its own, so it is information, as in useStatusJob.
        if (!shown) {
          toast({
            title: message(failure.kind, failure, current),
            description: forVote(current),
            type: failure.kind === 'timeout' ? 'info' : 'error',
            duration: 7000,
            closable: true,
          })
        }
      } else {
        setLastFailure(null)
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
    reset: () => setLastFailure(null),
  }
}

export type EndDateChange = ReturnType<typeof useProcessEndDateChange>
