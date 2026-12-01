import type { VotingProcessResponse } from '@vocdoni/api-types'
import { isQuestionByQuestion } from '~src/types/voting-process'

/**
 * When the organiser opens several questions together on a vote that starts paused, voters either step through them
 * one per screen (`oneByOne`) or see them all on one screen (`together`). The choice is stored on every question under
 * `metadata.voterLayout`. A paused vote that predates the choice has none and keeps one per screen; a vote that does
 * not start paused never uses it.
 */
const VOTER_LAYOUT_KEY = 'voterLayout'
const ONE_BY_ONE = 'oneByOne'
const TOGETHER = 'together'

export type VoterLayoutChoice = typeof ONE_BY_ONE | typeof TOGETHER

type WithMetadata = { metadata?: Record<string, unknown> | null } | null | undefined

const choiceOf = (question: WithMetadata): VoterLayoutChoice | null => {
  const value = question?.metadata?.[VOTER_LAYOUT_KEY]
  if (value === ONE_BY_ONE || value === TOGETHER) return value
  return null
}

/** The creator's layout choice, from the first question that carries a valid one; null when none does. */
export const voterLayoutChoice = (questions: readonly WithMetadata[] | null | undefined): VoterLayoutChoice | null =>
  (questions ?? []).map(choiceOf).find((choice) => choice !== null) ?? null

/** The vote is paused and its voters see the open set of questions together on one screen. */
export const showsOpenSetTogether = (process: VotingProcessResponse | null | undefined): boolean =>
  isQuestionByQuestion(process) && voterLayoutChoice(process?.questions) === TOGETHER

/** The metadata entry merged into every question of a new paused vote. */
export const voterLayoutMetadata = (oneByOne: boolean): Record<string, unknown> => ({
  [VOTER_LAYOUT_KEY]: oneByOne ? ONE_BY_ONE : TOGETHER,
})
