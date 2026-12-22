import type { VotingProcessQuestion, VotingProcessResponse } from '@vocdoni/api-types'
import { isQuestionByQuestion } from '~src/types/voting-process'
import { tallyIsPublic } from '~utils/question-tally'
import { voterResultsChoice, voterSeesQuestionResult } from '~utils/voter-results'
import type { RoomQuestion } from './voter-flow'

/**
 * Whether a question's result shows to this voter while the vote runs: the creator shows results (or a vote that
 * predates the choice and did not start paused, which offers its live results), the tally can be shown, and the
 * question is closed or this voter's vote on it is on chain. A question still to vote never shows a tally.
 */
export const questionResultShown = (
  election: VotingProcessResponse,
  question: VotingProcessQuestion,
  entry: Pick<RoomQuestion, 'state' | 'cast'>
): boolean => {
  const creatorShows =
    voterSeesQuestionResult(question) ||
    (voterResultsChoice(election.questions) === null && !isQuestionByQuestion(election))
  if (!creatorShows || !tallyIsPublic(question)) return false
  if (entry.state === 'closed') return true
  return (entry.state === 'open' || entry.state === 'paused') && entry.cast === 'recorded'
}
