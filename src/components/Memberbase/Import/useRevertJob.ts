import { useEffect } from 'react'
import { type RevertRefusal, revertErrorKind, useImportRecord, useRevertImport } from '~queries/member-imports'
import { useImportJobProgress, useInvalidateMembers } from '~queries/members'

export type RevertJobResult = { removed?: number; restored?: number }

export type RevertState =
  | { status: 'idle' }
  | { status: 'pending' }
  | ({ status: 'done' } & RevertJobResult)
  // A retry is only offered when the record says the undo itself failed; a refused or unsent undo changed nothing
  | { status: 'failed'; canRetry: boolean }
  | { status: 'refused'; refusal: RevertRefusal }

/**
 * Starts the undo of an import and follows its job. The member lists and the import record refresh once the job
 * ends, so the record's status (reverted or revertFailed) is read from there.
 */
export const useRevertJob = (importId: string | null) => {
  const revert = useRevertImport()
  const record = useImportRecord(importId)
  const invalidateMembers = useInvalidateMembers()
  const job = useImportJobProgress(revert.data?.jobId ?? null)
  const jobStatus = job.data?.status
  const ended = jobStatus === 'completed' || jobStatus === 'failed'

  useEffect(() => {
    if (!ended || !importId) return
    void invalidateMembers()
    void record.refetch()
    // Only the job's end matters here; the query handles change on their own
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ended, importId])

  const start = () => {
    if (importId) revert.mutate(importId)
  }

  const state = ((): RevertState => {
    if (revert.error) {
      const refusal = revertErrorKind(revert.error)
      return refusal ? { status: 'refused', refusal } : { status: 'failed', canRetry: false }
    }
    if (revert.isPending) return { status: 'pending' }
    if (!revert.data) return { status: 'idle' }
    if (jobStatus === 'completed') {
      const result = job.data?.result as RevertJobResult | undefined
      return { status: 'done', removed: result?.removed, restored: result?.restored }
    }
    if (jobStatus === 'failed') return { status: 'failed', canRetry: record.data?.status === 'revertFailed' }
    return { status: 'pending' }
  })()

  return { state, start }
}
