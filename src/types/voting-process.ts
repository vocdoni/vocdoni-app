import type { CreateVotingProcessRequest, VotingProcessResponse } from '@vocdoni/api-types'

/**
 * Question-by-question votes are created with `initialStatus: 'PAUSED'` (saas-backend#668). @vocdoni/api-types 2.5
 * does not type the field yet (vocdoni-integrator-sdk#76); the client spreads unknown fields both ways, so it passes
 * through untouched. Reads return `'PAUSED'` or nothing. Delete these types once the SDK ships them.
 */
export type InitialStatus = 'PAUSED'

/**
 * `commitMetadataHash` (saas-backend#740, untyped in @vocdoni/api-types) makes every election commit its metadata
 * hash on chain; this app always sets it, so the content of every process it creates can be verified.
 */
export type CreateVotingProcessRequestWithMode = CreateVotingProcessRequest & {
  initialStatus?: InitialStatus
  commitMetadataHash?: boolean
}

/** A process read with the untyped fields this app relies on: the mode and the legacy projection flag. */
export type VotingProcessWithMode = VotingProcessResponse & { initialStatus?: InitialStatus; legacy?: boolean }

/**
 * The vote started paused: the organizer opens its questions by hand. The voter's layout is a separate choice, see
 * `~utils/voter-layout`.
 */
export const isQuestionByQuestion = (process: VotingProcessResponse | null | undefined): boolean =>
  (process as VotingProcessWithMode | null | undefined)?.initialStatus === 'PAUSED'

/** Legacy vochain processes the backend appends to the list as read-only projections. */
export const isLegacyProcess = (process: VotingProcessResponse): boolean =>
  (process as VotingProcessWithMode).legacy === true
