import type { VotingProcessResponse } from '@vocdoni/api-types'
import { isQuestionByQuestion } from '~src/types/voting-process'

/**
 * How voters see an open set of questions on a vote that starts paused: one per screen (`oneByOne`) or all on one
 * screen (`together`). Stored on every question under `metadata.voterLayout`; a vote without it keeps one per screen,
 * and a vote that did not start paused ignores the key.
 */
const VOTER_LAYOUT_KEY = 'voterLayout'
const ONE_BY_ONE = 'oneByOne'
const TOGETHER = 'together'

/**
 * Which questions the voters of a paused vote see: every one (`all`) or the ones open now (`open`). Stored on every
 * question under `metadata.voterQuestions`; a vote without it shows the open ones.
 */
const VOTER_QUESTIONS_KEY = 'voterQuestions'
const ALL = 'all'
const OPEN = 'open'

export type VoterLayoutChoice = typeof ONE_BY_ONE | typeof TOGETHER
export type VoterQuestionsChoice = typeof ALL | typeof OPEN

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

/** The creator's questions choice, from the first question that carries a valid one; null when none does. */
export const voterQuestionsChoice = (
  questions: readonly WithMetadata[] | null | undefined
): VoterQuestionsChoice | null => firstChoice(questions, VOTER_QUESTIONS_KEY, [ALL, OPEN])

/** The vote is paused and its voters see the open set of questions together on one screen. */
export const showsOpenSetTogether = (process: VotingProcessResponse | null | undefined): boolean =>
  isQuestionByQuestion(process) && voterLayoutChoice(process?.questions) === TOGETHER

/** The vote is paused and its voters see every question, not only the open ones. */
export const showsAllQuestions = (process: VotingProcessResponse | null | undefined): boolean =>
  isQuestionByQuestion(process) && voterQuestionsChoice(process?.questions) === ALL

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

/** The metadata entry merged into every question of a paused vote for the questions choice. */
export const voterQuestionsMetadata = (all: boolean): Record<string, unknown> => ({
  [VOTER_QUESTIONS_KEY]: all ? ALL : OPEN,
})
