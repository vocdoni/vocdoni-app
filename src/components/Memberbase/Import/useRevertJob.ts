import { useEffect, useRef, useState } from 'react'
import {
  type ImportRecord,
  type RevertRefusal,
  revertErrorKind,
  useImportRecord,
  useRevertImport,
} from '~queries/member-imports'
import { type ImportJob, useImportJobProgress, useInvalidateMembers } from '~queries/members'
import { hasOtherErrors, keptMemberIds } from './keptMembers'

export type RevertState =
  | { status: 'idle' }
  | { status: 'pending' }
  // The counts are unknown when only the record shows the undo ended
  // The members the undo left as they are, by id: an undo can complete and still keep some
  // What the finished job reports beyond its counts. `unknown`: the job could not be read, so nothing is known about
  // the members or the censuses. `otherErrors`: a note that is not a kept member, such as a census that was not resized
  | {
      status: 'done'
      removed?: number
      restored?: number
      keptMembers?: string[]
      otherErrors?: boolean
      unknown?: boolean
    }
  // A failed request changed nothing, so it can be sent again; a record that says revertFailed can be retried too
  | { status: 'failed'; canRetry: boolean }
  // The record says revertFailed, but the retry deadline has passed: the undo can no longer be sent
  | { status: 'expired' }
  // The job poll and the record cannot say whether the undo ran, so the page must be reloaded to see it
  | { status: 'unconfirmed' }
  // A refusal that can clear (a member signed for in a vote, the import busy) can be sent again on a revertFailed record
  | { status: 'refused'; refusal: RevertRefusal; canRetry?: boolean }

// A failed undo can be sent again until the retention after the undo window: ImportChangeRetention in saas-backend's
// db/org_member_imports_types.go. The record's revertibleUntil is the window's end.
const CHANGE_RETENTION_MS = 7 * 24 * 60 * 60 * 1000

const retryOpen = (record: ImportRecord | undefined) =>
  record?.status === 'revertFailed' &&
  !!record.revertibleUntil &&
  Date.now() < Date.parse(record.revertibleUntil) + CHANGE_RETENTION_MS

/**
 * Starts the undo of an import and follows it. When the request errors or the job poll gives up, the import record, which
 * keeps polling while the undo runs, decides. The member lists and the record refresh once an attempt settles.
 */
// A completed undo's outcome from its job: the notes name the members it kept and any other error it reported
const undoneFrom = (job: ImportJob | undefined): RevertState => {
  const notes = job?.errors ?? []
  const keptMembers = keptMemberIds(notes)
  return {
    status: 'done',
    removed: job?.result?.removed,
    restored: job?.result?.restored,
    ...(keptMembers.length > 0 && { keptMembers }),
    ...(hasOtherErrors(notes) && { otherErrors: true }),
  }
}

export const useRevertJob = (importId: string | null) => {
  const revert = useRevertImport()
  const record = useImportRecord(importId)
  const { refetch: refetchRecord } = record
  const invalidateMembers = useInvalidateMembers()
  const { error: revertError, submittedAt: attempt } = revert
  // After a lost response the record names the undo's job, so its outcome can still be read
  const jobId = revert.data?.jobId ?? (revertError ? (record.data?.revertJobId ?? null) : null)
  const job = useImportJobProgress(jobId)
  const jobStatus = job.data?.status
  const recordStatus = record.data?.status
  const canRetry = retryOpen(record.data)
  // A record that says revertFailed is retried while the retry deadline is open, and is expired once it has passed
  const failedUndo = (): RevertState => (canRetry ? { status: 'failed', canRetry: true } : { status: 'expired' })
  // The undo the record reads as reverted, from its job: a job that cannot be read leaves its details unknown
  const reverted = (): RevertState => {
    if (job.data?.status === 'completed') return undoneFrom(job.data)
    if (!jobId || job.isError || job.data?.status === 'failed') return { status: 'done', unknown: true }
    return { status: 'pending' }
  }
  // A lost response, or a refusal that follows one, leaves the outcome on the record: only a read made after this
  // attempt's error can tell. The promise resolves when that read lands, failed or not.
  const [readFor, setReadFor] = useState<number>()
  useEffect(() => {
    if (!revertError) return
    void refetchRecord().then(() => setReadFor(attempt))
  }, [revertError, attempt, refetchRecord])

  const current = ((): RevertState => {
    if (revertError) {
      if (readFor !== attempt || recordStatus === 'reverting') return { status: 'pending' }
      if (recordStatus === 'reverted') return reverted()
      const refusal = revertErrorKind(revertError)
      // The backend answers these refusals before it changes the record, so the record's status says nothing about them
      const clears = refusal?.kind === 'signedFor' || refusal?.kind === 'busy'
      if (refusal && (recordStatus !== 'revertFailed' || clears))
        return { status: 'refused', refusal, ...(canRetry && { canRetry: true }) }
      if (recordStatus === 'revertFailed') return failedUndo()
      return { status: 'failed', canRetry: true }
    }
    if (revert.isPending) return { status: 'pending' }
    // Without an attempt in this page, a record left revertFailed by an earlier page load is still a failed undo
    if (!revert.data) return recordStatus === 'revertFailed' ? failedUndo() : { status: 'idle' }
    if (jobStatus === 'completed') return undoneFrom(job.data)
    if (jobStatus === 'failed')
      return recordStatus === 'revertFailed' ? failedUndo() : { status: 'failed', canRetry: false }
    if (job.isError) {
      if (record.isError || !recordStatus) return { status: 'unconfirmed' }
      if (recordStatus === 'reverted') return { status: 'done', unknown: true }
      if (recordStatus === 'revertFailed') return failedUndo()
      if (recordStatus === 'reverting' || recordStatus === 'running') return { status: 'pending' }
      return { status: 'unconfirmed' }
    }
    return { status: 'pending' }
  })()

  // What this attempt settled on: a later read of the record cannot take it back to pending
  const outcome = useRef<{ attempt: number; state: RevertState }>(undefined)
  const kept = outcome.current?.attempt === attempt ? outcome.current.state : undefined
  const state = current.status === 'pending' && kept ? kept : current
  useEffect(() => {
    if (state.status !== 'idle' && state.status !== 'pending') outcome.current = { attempt, state }
  })

  const settled = state.status === 'done' || state.status === 'failed' || state.status === 'expired'
  // The deps change identity on every render, so the refresh runs once per attempt
  const refreshedFor = useRef<number>(undefined)
  useEffect(() => {
    if (!settled || !importId || refreshedFor.current === attempt) return
    refreshedFor.current = attempt
    void invalidateMembers()
    void refetchRecord()
  }, [settled, importId, attempt, invalidateMembers, refetchRecord])

  const start = () => {
    if (importId && state.status !== 'pending') revert.mutate(importId)
  }

  return { state, start }
}
