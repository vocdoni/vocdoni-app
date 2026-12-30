import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { JobFailedError } from '@vocdoni/api-client'
import type { JobStatusResponse, MultiLangString, VotingProcessResponse } from '@vocdoni/api-types'
import { useTranslation } from 'react-i18next'
import { ApiEndpoints, ApiError, getApiErrorMessage } from '~components/Auth/api'
import { useAuth } from '~components/Auth/useAuth'
import { useApiClient } from '~src/providers/ApiClientProvider'
import { QueryKeys } from './keys'

// The content GET/PUT /processes/{processId}/metadata read and write. Mirrors the SDK's VotingProcessMetadata, which
// gives way to it (and these calls to getProcessMetadata / updateProcessMetadataAndWait) once that SDK release lands.
export type ProcessMetadataChoiceMeta = {
  description?: string
  image?: string | { default?: string; thumbnail?: string }
  [key: string]: unknown
}

export type ProcessMetadataChoice = {
  title: MultiLangString
  /** Replaces the choice's whole display info; absent keeps it as stored. */
  meta?: ProcessMetadataChoiceMeta
}

export type ProcessMetadataQuestion = {
  title: MultiLangString
  description?: MultiLangString
  /** One entry per choice, in the question's order: choices can be reworded, never added or removed. */
  choices: ProcessMetadataChoice[]
}

export type ProcessMetadata = {
  title: MultiLangString
  description?: MultiLangString
  header?: string
  streamUri?: string
  /** One entry per question, in process order. */
  questions: ProcessMetadataQuestion[]
}

// A metadata transaction the chain drops is failed once its mempool TTL passes, which the backend bounds at 16 minutes.
export const METADATA_EDIT_TIMEOUT_MS = 16 * 60_000

/** Statuses in which the chain accepts a metadata update of an election (ONGOING is the app's name for READY). */
const EDITABLE_STATUSES = new Set(['READY', 'ONGOING', 'PAUSED'])

/** Whether a question's own texts can still change: closed and canceled questions keep theirs. */
export const questionContentEditable = (question: { status?: string }) => EDITABLE_STATUSES.has(question.status ?? '')

/**
 * Whether the content of a published process can be edited: it commits its metadata hash on chain (the only kind the
 * backend lets change once published) and has a question still open or paused.
 */
export const canEditPublishedContent = (process: VotingProcessResponse | undefined) => {
  if (!process?.published) return false
  // Typed by the SDK from vocdoni-integrator-sdk#80 on.
  if (!(process as { commitMetadataHash?: boolean }).commitMetadataHash) return false
  return process.questions.some(questionContentEditable)
}

export type MetadataEditErrorKind =
  | 'busy'
  | 'editPending'
  | 'publishing'
  | 'notEditable'
  | 'changed'
  | 'image'
  | 'unavailableLater'
  | 'partial'
  | 'failed'
  | 'timeout'
  | 'other'

/** Entries a `set_process_metadata` job reports as failed: those elections kept their previous version. */
const failedEntries = (job: JobStatusResponse | undefined) => {
  const result = job?.result as
    | { questions?: { questionId?: string; status?: string }[]; parent?: { status?: string } }
    | undefined
  const questions = (result?.questions ?? []).filter((entry) => entry.status === 'failed')
  return { questionIds: questions.map((entry) => entry.questionId ?? ''), parent: result?.parent?.status === 'failed' }
}

const DRAIN = /recovering a dropped transaction/

/** Maps a failed edit to the message the organiser reads; never the backend's raw text. */
export const metadataEditErrorKind = (error: unknown): MetadataEditErrorKind => {
  if (error instanceof JobFailedError) {
    const failed = failedEntries(error.job)
    const total =
      (error.job?.result?.questions?.length ?? 0) + ((error.job?.result as { parent?: unknown })?.parent ? 1 : 0)
    const failedCount = failed.questionIds.length + (failed.parent ? 1 : 0)
    return failedCount && failedCount < total ? 'partial' : 'failed'
  }
  if (error instanceof ApiError) {
    const status = error.response?.status
    const code = error.apiError?.code
    if (status === 503 && (code === 50304 || (code === 50303 && DRAIN.test(getApiErrorMessage(error) ?? ''))))
      return 'unavailableLater'
    // 50301 (the transaction queue is full) and 50303 (a short organisation lock) clear in seconds.
    if (status === 503) return 'busy'
    if (code === 40905) return 'busy'
    if (code === 40911) return 'editPending'
    if (code === 40903 || code === 40904) return 'publishing'
    if (code === 40912) return 'notEditable'
    if (code === 40186) return 'image'
    // 400: the questions or choices no longer match the process, so the form was built from a stale read.
    if (status === 400) return 'changed'
    // A 500 is answered before any job is created, so the same edit is safe to send again.
    if (status === 500) return 'failed'
    return 'other'
  }
  if (error instanceof Error && error.message.startsWith('Timed out waiting for job')) return 'timeout'
  return 'other'
}

// Sending the same edit again finishes these: the elections already updated are skipped.
const RETRYABLE: ReadonlySet<MetadataEditErrorKind> = new Set([
  'busy',
  'editPending',
  'unavailableLater',
  'partial',
  'failed',
])

export const metadataEditRetryable = (kind: MetadataEditErrorKind) => RETRYABLE.has(kind)

/** The image URL a 40186 refusal names (`<field>: <url>: <reason>`), if any. */
export const refusedImageUrl = (error: unknown) => {
  if (!(error instanceof ApiError) || error.apiError?.code !== 40186) return undefined
  return getApiErrorMessage(error)?.match(/(https?:\/\/[^\s:]+(?::\d+)?[^\s:]*)/)?.[1]
}

export const useMetadataEditErrorMessage = () => {
  const { t } = useTranslation()
  return (kind: MetadataEditErrorKind, imageUrl?: string): string => {
    switch (kind) {
      case 'busy':
        return t('votes.edit_content.error.busy', {
          defaultValue: 'Another change of this vote is under way. Try again in a few seconds.',
        })
      case 'editPending':
        return t('votes.edit_content.error.edit_pending', {
          defaultValue: 'The previous edit is not finished yet. Wait for it to finish, then edit again.',
        })
      case 'publishing':
        return t('votes.edit_content.error.publishing', {
          defaultValue: 'The vote is still being published. Try again once it is published.',
        })
      case 'notEditable':
        return t('votes.edit_content.error.not_editable', {
          defaultValue: 'This vote can no longer be edited: only open or paused questions can change.',
        })
      case 'changed':
        return t('votes.edit_content.error.changed', {
          defaultValue: 'The vote changed while you were editing. Reload the page and try again.',
        })
      case 'image':
        return imageUrl
          ? t('votes.edit_content.error.image_url', {
              defaultValue: 'The image at {{url}} could not be imported. Use another image and try again.',
              url: imageUrl,
            })
          : t('votes.edit_content.error.image', {
              defaultValue: 'An image could not be imported. Use another image and try again.',
            })
      case 'unavailableLater':
        return t('votes.edit_content.error.unavailable_later', {
          defaultValue: 'The service is busy finishing other changes. Try again in a few minutes.',
        })
      case 'partial':
        return t('votes.edit_content.error.partial', {
          defaultValue: 'Part of the edit was not saved. Save again to finish it.',
        })
      case 'failed':
        return t('votes.edit_content.error.failed', { defaultValue: 'The edit could not be saved. Try again.' })
      case 'timeout':
        return t('votes.edit_content.error.timeout', {
          defaultValue: 'This is taking longer than expected. The vote will show the edit once it is saved.',
        })
      case 'other':
        return t('votes.error.other', { defaultValue: 'Something went wrong. Reload the page and try again.' })
    }
  }
}

/**
 * The stored content of a process, as the edit form starts from it. Read again on every mount: a form filled from the
 * cache would offer the texts of before the last edit, and saving it would publish them back.
 */
export const useProcessMetadata = (processId: string | undefined, enabled = true) => {
  const { bearedFetch } = useAuth()
  return useQuery({
    queryKey: QueryKeys.process.metadata(processId),
    queryFn: () => bearedFetch<ProcessMetadata>(ApiEndpoints.ProcessMetadata.replace('{processId}', processId!)),
    enabled: !!processId && enabled,
    refetchOnMount: 'always',
  })
}

/** One published edit, as GET /processes/{processId}/metadata/history lists them (oldest first). */
export type ProcessMetadataEdit = {
  at: string
  by: { email?: string; name?: string }
  /** The texts it changed, summed over the elections it reached. */
  changes: number
  elections: number
}

/** The published edits of a process's texts; managers only. */
export const useProcessMetadataHistory = (processId: string | undefined, enabled = true) => {
  const { bearedFetch } = useAuth()
  return useQuery({
    queryKey: QueryKeys.process.metadataHistory(processId),
    // Gives way to the SDK's getProcessMetadataHistory (vocdoni-integrator-sdk#80) once that release lands.
    queryFn: async () =>
      (
        await bearedFetch<{ edits?: ProcessMetadataEdit[] }>(
          ApiEndpoints.ProcessMetadataHistory.replace('{processId}', processId!)
        )
      )?.edits ?? [],
    enabled: !!processId && enabled,
  })
}

export type MetadataEditOutcome =
  | { ok: true; changed: boolean }
  | {
      ok: false
      kind: MetadataEditErrorKind
      retryable: boolean
      imageUrl?: string
      /** On a partial failure, the questions that kept their previous texts. */
      failedQuestionIds?: string[]
    }

/**
 * Saves an edit of a process's content and waits for its job: 200 when nothing on chain changes (no job), 202 with a
 * job otherwise. Whatever the outcome, the process and its content are read again, so the verification and the report
 * follow the version the chain now commits.
 */
export const useProcessMetadataEdit = (processId: string | undefined) => {
  const { client } = useApiClient()
  const { bearedFetch } = useAuth()
  const queryClient = useQueryClient()

  const mutation = useMutation<MetadataEditOutcome, never, ProcessMetadata>({
    mutationKey: QueryKeys.process.metadataEdit(processId),
    mutationFn: async (metadata) => {
      if (!processId) return { ok: false, kind: 'other', retryable: false }
      let outcome: MetadataEditOutcome
      let sent = false
      try {
        const enqueued = await bearedFetch<{ jobId: string } | undefined>(
          ApiEndpoints.ProcessMetadata.replace('{processId}', processId),
          { method: 'PUT', body: metadata }
        )
        sent = true
        if (enqueued?.jobId) await client.jobs.waitFor(enqueued.jobId, { timeoutMs: METADATA_EDIT_TIMEOUT_MS })
        outcome = { ok: true, changed: !!enqueued?.jobId }
      } catch (error) {
        // A wait that gives up leaves the job running, as a timeout does.
        const kind = sent && !(error instanceof JobFailedError) ? 'timeout' : metadataEditErrorKind(error)
        if (kind === 'other') console.error('Metadata edit failed', error)
        outcome = {
          ok: false,
          kind,
          retryable: metadataEditRetryable(kind),
          imageUrl: refusedImageUrl(error),
          failedQuestionIds: error instanceof JobFailedError ? failedEntries(error.job).questionIds : undefined,
        }
      }
      await Promise.allSettled([
        queryClient.invalidateQueries({ queryKey: QueryKeys.election.process(processId) }),
        queryClient.invalidateQueries({ queryKey: QueryKeys.process.metadata(processId) }),
        queryClient.invalidateQueries({ queryKey: QueryKeys.process.metadataHistory(processId) }),
      ])
      void queryClient.invalidateQueries({ queryKey: QueryKeys.organization.votesAll })
      void queryClient.invalidateQueries({ queryKey: QueryKeys.organization.electionLists })
      return outcome
    },
  })

  return {
    save: (metadata: ProcessMetadata) => mutation.mutateAsync(metadata),
    pending: mutation.isPending,
    outcome: mutation.data,
    reset: mutation.reset,
  }
}
