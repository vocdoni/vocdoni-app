import { useEffect, useRef, useState } from 'react'
import { type RevertRefusal, revertErrorKind, useImportRecord, useRevertImport } from '~queries/member-imports'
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

/**
 * Starts the undo of an import and follows its job. The member lists and the import record refresh once the undo
 * settles. When the job poll gives up, the import record, which keeps polling while the undo runs, decides.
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
  const { error: revertError } = revert
  // When the undo errored: a lost response or a second undo leaves its outcome on the record, read after this
  const [errorAt, setErrorAt] = useState<number>()
  useEffect(() => {
    if (!revertError) return
    setErrorAt(Date.now())
    void refetchRecord()
  }, [revertError, refetchRecord])

  const state = ((): RevertState => {
    if (revertError) {
      // Only the first read after the error decides: later fetches of the same record must not undo its outcome
      const readAfterError = record.isError || (errorAt !== undefined && (record.dataUpdatedAt ?? 0) >= errorAt)
      if (!readAfterError || recordStatus === 'reverting') return { status: 'pending' }
      if (recordStatus === 'reverted') return { status: 'done' }
      if (recordStatus === 'revertFailed') return { status: 'failed', canRetry: true }
      const refusal = revertErrorKind(revertError)
      return refusal ? { status: 'refused', refusal } : { status: 'failed', canRetry: true }
    }
    if (revert.isPending) return { status: 'pending' }
    if (!revert.data) return { status: 'idle' }
    if (jobStatus === 'completed') {
      const result = job.data?.result
      return { status: 'done', removed: result?.removed, restored: result?.restored }
    }
    if (jobStatus === 'failed') return { status: 'failed', canRetry: recordStatus === 'revertFailed' }
    if (job.isError) {
      if (record.isError || !recordStatus) return { status: 'unconfirmed' }
      if (recordStatus === 'reverted') return { status: 'done' }
      if (recordStatus === 'revertFailed') return { status: 'failed', canRetry: true }
      if (recordStatus === 'reverting' || recordStatus === 'running') return { status: 'pending' }
      return { status: 'unconfirmed' }
    }
    return { status: 'pending' }
  })()

  const settled = state.status === 'done' || state.status === 'failed'
  // The deps change identity on every render, so the refresh runs once per undo
  const refreshedFor = useRef<string | null>(null)
  // Per attempt: a retry whose response is lost must refresh the members again when its outcome settles
  const refreshKey = jobId ?? String(revert.submittedAt)
  useEffect(() => {
    if (!settled || !importId || refreshedFor.current === refreshKey) return
    refreshedFor.current = refreshKey
    void invalidateMembers()
    void refetchRecord()
  }, [settled, importId, refreshKey, invalidateMembers, refetchRecord])

  const start = () => {
    if (importId && state.status !== 'pending') revert.mutate(importId)
  }

  return { state, start }
}
