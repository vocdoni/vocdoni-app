import { useEffect, useRef, useState } from 'react'
import {
  type ImportRecord,
  type RevertRefusal,
  revertErrorKind,
  useImportRecord,
  useRevertImport,
} from '~queries/member-imports'
import { useImportJobProgress, useInvalidateMembers } from '~queries/members'

export type RevertState =
  | { status: 'idle' }
  | { status: 'pending' }
  // The counts are unknown when only the record shows the undo ended
  | { status: 'done'; removed?: number; restored?: number }
  // A failed request changed nothing, so it can be sent again; a record that says revertFailed can be retried too
  | { status: 'failed'; canRetry: boolean }
  // The job poll and the record cannot say whether the undo ran, so the page must be reloaded to see it
  | { status: 'unconfirmed' }
  | { status: 'refused'; refusal: RevertRefusal }

const HOUR_MS = 60 * 60 * 1000
// A failed undo can be sent again until the window and the retention after it have passed: the constants of
// ImportRevertWindow and ImportChangeRetention in saas-backend's db/org_member_imports_types.go
const REVERT_WINDOW_MS = 24 * HOUR_MS
const CHANGE_RETENTION_MS = 7 * 24 * HOUR_MS

// Whether a record that says revertFailed can still be retried, by the backend's clock from its completion
const retryOpen = (record: ImportRecord | undefined) =>
  record?.status === 'revertFailed' &&
  !!record.completedAt &&
  Date.now() < Date.parse(record.completedAt) + REVERT_WINDOW_MS + CHANGE_RETENTION_MS

/**
 * Starts the undo of an import and follows it. When the request errors or the job poll gives up, the import record, which
 * keeps polling while the undo runs, decides. The member lists and the record refresh once an attempt settles.
 */
export const useRevertJob = (importId: string | null) => {
  const revert = useRevertImport()
  const record = useImportRecord(importId)
  const { refetch: refetchRecord } = record
  const invalidateMembers = useInvalidateMembers()
  const jobId = revert.data?.jobId ?? null
  const job = useImportJobProgress(jobId)
  const jobStatus = job.data?.status
  const recordStatus = record.data?.status
  const canRetry = retryOpen(record.data)
  const { error: revertError, submittedAt: attempt } = revert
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
      if (recordStatus === 'reverted') return { status: 'done' }
      if (recordStatus === 'revertFailed') return { status: 'failed', canRetry }
      const refusal = revertErrorKind(revertError)
      return refusal ? { status: 'refused', refusal } : { status: 'failed', canRetry: true }
    }
    if (revert.isPending) return { status: 'pending' }
    // Without an attempt in this page, a record left revertFailed by an earlier page load is still a failed undo
    if (!revert.data) return recordStatus === 'revertFailed' ? { status: 'failed', canRetry } : { status: 'idle' }
    if (jobStatus === 'completed') {
      const result = job.data?.result
      return { status: 'done', removed: result?.removed, restored: result?.restored }
    }
    if (jobStatus === 'failed') return { status: 'failed', canRetry }
    if (job.isError) {
      if (record.isError || !recordStatus) return { status: 'unconfirmed' }
      if (recordStatus === 'reverted') return { status: 'done' }
      if (recordStatus === 'revertFailed') return { status: 'failed', canRetry }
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

  const settled = state.status === 'done' || state.status === 'failed'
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
