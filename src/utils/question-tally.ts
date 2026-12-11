import type { QuestionResults, VotingProcessQuestion } from '@vocdoni/api-types'
import { BallotType, decodeQuestionResults, tryInferQuestionBallotType } from '@vocdoni/ballot'

export type Tally = { key: string; value?: number; votes: number }

// shortcut: @vocdoni/api-types lacks these two fields until vocdoni-integrator-sdk#162 ships; drop it on that bump.
type ExtraCounts = { blankVotes?: string; abstentions?: number }

/**
 * The blank choice's tally, in the tally's unit (weight on a weighted census), as served: a weight can pass 2^53, so it
 * stays a string. Undefined when not served.
 */
export const blankVotesOf = (results?: QuestionResults): string | undefined =>
  (results as ExtraCounts | undefined)?.blankVotes || undefined

/**
 * Eligible members who identified and did not answer the question, frozen at its close. Undefined (never 0) on legacy
 * processes and when the backend cannot count them.
 */
export const abstentionsOf = (results?: QuestionResults): number | undefined =>
  (results as ExtraCounts | undefined)?.abstentions

/**
 * The results with the blank votes and abstentions the served entry has and they lack. The counts come with or without
 * a tally (a secret question has none until it ends), so they are merged even when the tally is not.
 */
export const withServedCounts = (results?: QuestionResults, served?: QuestionResults): QuestionResults | undefined => {
  const blankVotes = blankVotesOf(results) ?? blankVotesOf(served)
  const abstentions = abstentionsOf(results) ?? abstentionsOf(served)
  if (blankVotes === blankVotesOf(results) && abstentions === abstentionsOf(results)) return results
  return { ...results, blankVotes, abstentions } as QuestionResults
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
    const rows: Tally[] = question.choices.map((choice) => ({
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
