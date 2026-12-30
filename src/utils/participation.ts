import { processVoteCount } from '@vocdoni/api-client'
import type { VotingProcessResponse, VotingProcessResultsResponse } from '@vocdoni/api-types'
import { abstentionsOf, type CountedQuestionResults } from './question-tally'
import { percentOf } from './vote-state'

/** Members who took part in a vote (they identified on the voting page, voted or not), over its census. */
export type Participation = { tookPart: number; census: number }

/**
 * Who took part, served to a manager of the vote only. Undefined when it cannot be told: whoever voted had
 * identified, so fewer logins than votes is an incomplete record, and a census smaller than them lost members since.
 */
export const participationOf = (
  election: VotingProcessResponse,
  results: VotingProcessResultsResponse | null | undefined,
  canManage: boolean
): Participation | undefined => {
  const census = election.census?.size
  // Logins and votes come from the same read, so two polls cannot disagree.
  const carried = 'results' in election ? election.results?.identifiedUsers : undefined
  const tookPart = carried ?? results?.identifiedUsers
  const voted =
    carried === undefined
      ? processVoteCount(results)
      : Math.max(0, ...election.questions.map((question) => question.results?.voteCount ?? 0))
  if (!canManage || tookPart === undefined || !census || tookPart > census || voted > tookPart) return undefined
  return { tookPart, census }
}

/** A question's votes, and its participants: the members who had identified by its close, voted it or not. */
export type QuestionParticipation = { voted: number; participants: number }

/**
 * From the process read, or from the served results when it lacks the logins. Undefined when their record is missing
 * or incomplete.
 */
export const questionParticipationOf = (
  carried?: CountedQuestionResults,
  served?: CountedQuestionResults
): QuestionParticipation | undefined => {
  const source = abstentionsOf(carried) === undefined ? served : carried
  const abstentions = abstentionsOf(source)
  if (abstentions === undefined || (source?.identifiedUsers ?? Infinity) < (source?.voteCount ?? 0)) return undefined
  const voted = carried?.voteCount ?? served?.voteCount ?? 0
  return { voted, participants: voted + abstentions }
}

/** A part's share and the share of the rest: whole percentages that add up to 100. */
export const sharesOf = (part: number, whole: number): { percent: number; rest: number } => {
  const percent = percentOf(part, whole) ?? 0
  return { percent, rest: 100 - percent }
}
