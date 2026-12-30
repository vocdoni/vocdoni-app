import type { VotingProcessResponse } from '@vocdoni/api-types'

export { isQuestionByQuestion } from '@vocdoni/api-client'

/** A process read with the legacy projection flag, which api-types does not type. */
export type VotingProcessWithMode = VotingProcessResponse & { legacy?: boolean }

/** Legacy vochain processes the backend appends to the list as read-only projections. */
export const isLegacyProcess = (process: VotingProcessResponse): boolean =>
  (process as VotingProcessWithMode).legacy === true
