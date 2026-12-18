import { useEffect, useRef } from 'react'
import { type RevertRefusal, revertErrorKind, useImportRecord, useRevertImport } from '~queries/member-imports'
import { useImportJobProgress, useInvalidateMembers } from '~queries/members'

export type RevertState =
  | { status: 'idle' }
  | { status: 'pending' }
  // The counts are unknown when only the record shows the undo ended
  | { status: 'done'; removed?: number; restored?: number }
  // A retry is only offered when the record says the undo itself failed; a refused or unsent undo changed nothing
  | { status: 'failed'; canRetry: boolean }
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

  const state = ((): RevertState => {
    if (revert.error) {
      const refusal = revertErrorKind(revert.error)
      return refusal ? { status: 'refused', refusal } : { status: 'failed', canRetry: false }
    }
    if (revert.isPending) return { status: 'pending' }
    if (!revert.data) return { status: 'idle' }
    if (jobStatus === 'completed') {
      const result = job.data?.result
      return { status: 'done', removed: result?.removed, restored: result?.restored }
    }
    if (jobStatus === 'failed') return { status: 'failed', canRetry: recordStatus === 'revertFailed' }
    if (job.isError) {
      if (recordStatus === 'reverted') return { status: 'done' }
      return { status: 'failed', canRetry: recordStatus === 'revertFailed' }
    }
    return { status: 'pending' }
  })()

  const settled = state.status === 'done' || state.status === 'failed'
  // The deps change identity on every render, so the refresh runs once per undo
  const refreshedFor = useRef<string | null>(null)
  useEffect(() => {
    if (!settled || !importId || refreshedFor.current === jobId) return
    refreshedFor.current = jobId
    void invalidateMembers()
    void refetchRecord()
  }, [settled, importId, jobId, invalidateMembers, refetchRecord])

  const start = () => {
    if (importId && state.status !== 'pending') revert.mutate(importId)
  }

  return { state, start }
}
