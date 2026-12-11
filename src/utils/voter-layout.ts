import type { VotingProcessResponse } from '@vocdoni/api-types'
import { isQuestionByQuestion } from '~src/types/voting-process'

/**
 * How voters see the questions: one per screen (`oneByOne`) or all on one screen (`together`). Stored on every question
 * under `metadata.voterLayout`; a vote without it is together, unless it started paused.
 */
const VOTER_LAYOUT_KEY = 'voterLayout'
const ONE_BY_ONE = 'oneByOne'
const TOGETHER = 'together'

// Which questions voters saw, a choice older votes stored. It is ignored on read, and a copy drops it.
const VOTER_QUESTIONS_KEY = 'voterQuestions'

export type VoterLayoutChoice = typeof ONE_BY_ONE | typeof TOGETHER

type WithMetadata = { metadata?: Record<string, unknown> | null } | null | undefined

// The first question that carries a valid value decides for the whole vote; any other value reads as absent.
const firstChoice = <T extends string>(
  questions: readonly WithMetadata[] | null | undefined,
  key: string,
  valid: readonly T[]
): T | null =>
  (questions ?? [])
    .map((question) => question?.metadata?.[key])
    .find((value): value is T => (valid as readonly unknown[]).includes(value)) ?? null

/** The creator's layout choice, from the first question that carries a valid one; null when none does. */
export const voterLayoutChoice = (questions: readonly WithMetadata[] | null | undefined): VoterLayoutChoice | null =>
  firstChoice(questions, VOTER_LAYOUT_KEY, [ONE_BY_ONE, TOGETHER])

/**
 * Voters see the open questions together on one screen. With no stored choice that holds unless the vote started
 * paused, so votes published before the choice existed keep their single cast.
 */
export const showsOpenSetTogether = (process: VotingProcessResponse | null | undefined): boolean => {
  if (!process) return false
  const choice = voterLayoutChoice(process.questions)
  return choice ? choice === TOGETHER : !isQuestionByQuestion(process)
}

/**
 * Voters cast each question alone: the vote started paused, or it shows two or more questions one per screen. A voter
 * may then vote some questions only, so the highest per-question count is a floor of who voted, not the number.
 */
export const castsEachQuestionAlone = (process: VotingProcessResponse | null | undefined): boolean =>
  isQuestionByQuestion(process) || ((process?.questions.length ?? 0) > 1 && !showsOpenSetTogether(process))

/** The metadata entry merged into every question for the layout choice. */
export const voterLayoutMetadata = (oneByOne: boolean): Record<string, unknown> => ({
  [VOTER_LAYOUT_KEY]: oneByOne ? ONE_BY_ONE : TOGETHER,
})

/** A question's metadata without the layout choices, for a copy made with QUESTION_BY_QUESTION off. */
export const withoutVoterLayout = (
  metadata: Record<string, unknown> | undefined
): Record<string, unknown> | undefined => {
  if (!metadata) return metadata
  const { [VOTER_LAYOUT_KEY]: _layout, [VOTER_QUESTIONS_KEY]: _questions, ...rest } = metadata
  return rest
}

/** A question's metadata without the questions choice older votes stored. */
export const withoutVoterQuestions = (
  metadata: Record<string, unknown> | undefined
): Record<string, unknown> | undefined => {
  if (!metadata) return metadata
  const { [VOTER_QUESTIONS_KEY]: _questions, ...rest } = metadata
  return rest
}
