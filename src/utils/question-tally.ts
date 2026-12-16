import type { QuestionResults, VotingProcessQuestion } from '@vocdoni/api-types'
import { BallotType, decodeQuestionResults, tryInferQuestionBallotType } from '@vocdoni/ballot'

export type Tally = { key: string; value?: number; votes: number }

/**
 * The choices a ballot or a results table shows: the blank group of a secret multiple choice (K copies, all marked by
 * one blank vote) reads as its first blank, as `@vocdoni/react-components` shows it.
 */
export const visibleChoices = <T extends { blank?: boolean }>(choices: T[]): T[] => {
  const first = choices.find((choice) => choice.blank === true)
  return choices.filter((choice) => choice.blank !== true || choice === first)
}

/**
 * Both backend shapes of the counts: `identifiedUsers` (saas-backend#994) and the legacy per-question `abstentions`.
 * Delete this type once the SDK ships `identifiedUsers` and production no longer serves `abstentions`.
 */
export type CountedQuestionResults = QuestionResults & { identifiedUsers?: number; abstentions?: number }

/** Who identified while eligible and did not answer; undefined when it cannot be told. */
export const abstentionsOf = (results?: CountedQuestionResults | null): number | undefined => {
  if (typeof results?.identifiedUsers === 'number' && typeof results.voteCount === 'number') {
    return Math.max(results.identifiedUsers - results.voteCount, 0)
  }
  return typeof results?.abstentions === 'number' ? results.abstentions : undefined
}

/**
 * The results with the blank votes, identified users and abstentions the served entry has and they lack. They are
 * merged even without a tally (a secret question has none until it ends); voteCount stays the results' own.
 */
export const withServedCounts = (
  results?: CountedQuestionResults,
  served?: CountedQuestionResults
): CountedQuestionResults | undefined => {
  const blankVotes = results?.blankVotes ?? served?.blankVotes
  const identifiedUsers = results?.identifiedUsers ?? served?.identifiedUsers
  const abstentions = results?.abstentions ?? served?.abstentions
  if (
    blankVotes === results?.blankVotes &&
    identifiedUsers === results?.identifiedUsers &&
    abstentions === results?.abstentions
  )
    return results
  return { ...results, blankVotes, identifiedUsers, abstentions }
}

/**
 * A question's tally, one entry per choice in ballot order, then the abstentions of a multiple-choice question. Null
 * while there is none to read: not served yet, or a legacy question whose ballot type cannot be told.
 */
export const tallyOf = (question: VotingProcessQuestion, results?: QuestionResults): Tally[] | null => {
  if (!results?.results?.length || !tryInferQuestionBallotType(question)) return null
  try {
    const decoded = decodeQuestionResults(question, results.results)
    const byChoice = new Map<number | 'abstain', number>(decoded.map((entry) => [entry.choice, entry.votes] as const))
    const rows: Tally[] = visibleChoices(question.choices).map((choice) => ({
      key: String(choice.value),
      value: choice.value,
      votes: byChoice.get(choice.value) ?? 0,
    }))
    const abstain = byChoice.get('abstain')
    return abstain !== undefined ? [...rows, { key: 'abstain', votes: abstain }] : rows
  } catch {
    return null
  }
}

// Ranked and budget tallies count points; a quadratic one counts several votes per voter.
const POINTS: ReadonlySet<BallotType> = new Set([BallotType.Ranked, BallotType.Budget])

/** What a tally's figures count: points (ranked, budget), summed weights (a weighted census) or votes. */
export type TallyUnit = 'votes' | 'points' | 'weight'

export const tallyUnit = (question: VotingProcessQuestion, weighted: boolean): TallyUnit => {
  const type = tryInferQuestionBallotType(question)
  if (type && POINTS.has(type)) return 'points'
  return weighted ? 'weight' : 'votes'
}

/**
 * What a choice's share is taken of: the tally's total, so a question's shares add up to 100% whatever its type (a
 * multiple-choice share is of all the choices made, not of the people who answered; owner ruling 2026-11-18).
 */
export const tallyBase = (tally: Tally[]): number => tally.reduce((sum, entry) => sum + entry.votes, 0)

/**
 * How many people a multiple-choice question's shares can also be read against: the people who answered, when each
 * could pick several choices and every pick counts as one vote. Undefined for any other question, where the share of
 * the total already reads per person (one choice) or counts no people (points, weights).
 */
export const tallyPeople = (
  question: VotingProcessQuestion,
  results: QuestionResults | undefined,
  weighted: boolean
): number | undefined => {
  const type = tryInferQuestionBallotType(question)
  if (weighted || (type !== BallotType.MultiChoice && type !== BallotType.Approval)) return undefined
  return results?.voteCount || undefined
}

/**
 * Whether a question's tally may be shown: it has votes, it can be read, and a secret one only once the chain marked
 * it final. Any ballot type the tally decodes counts, ranked, budget and quadratic included.
 */
export const tallyIsPublic = (
  question: VotingProcessQuestion,
  results: QuestionResults | undefined = question.results
): boolean =>
  !!results?.voteCount && (!question.secretUntilTheEnd || results.finalResults === true) && !!tallyOf(question, results)
