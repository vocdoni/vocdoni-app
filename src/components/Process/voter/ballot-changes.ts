import type { VotingProcessResponse } from '@vocdoni/api-types'
import { textOf } from './format'

export type BallotTextField =
  | 'title'
  | 'description'
  | 'questionTitle'
  | 'questionDescription'
  | 'choiceTitle'
  | 'choiceDescription'

/** One text the voter was shown that reads differently now; `question` and `choice` are 0-based indexes. */
export type BallotTextChange = {
  key: string
  field: BallotTextField
  question?: number
  choice?: number
  before: string
  after: string
}

type Located = Omit<BallotTextChange, 'before' | 'after'> & { text: string }

const text = (value: unknown) => textOf(value as Parameters<typeof textOf>[0])

/** Every text the ballot shows, by a key that stays put while questions and choices keep their order. */
const ballotTexts = (election: VotingProcessResponse): Map<string, Located> => {
  const texts = new Map<string, Located>()
  const put = (entry: Located) => texts.set(entry.key, entry)
  put({ key: 't', field: 'title', text: text(election.title) })
  put({ key: 'd', field: 'description', text: text(election.description) })
  election.questions.forEach((question, q) => {
    put({ key: `q${q}.t`, field: 'questionTitle', question: q, text: text(question.title) })
    put({ key: `q${q}.d`, field: 'questionDescription', question: q, text: text(question.description) })
    question.choices.forEach((choice, c) => {
      put({ key: `q${q}.c${c}.t`, field: 'choiceTitle', question: q, choice: c, text: text(choice.title) })
      put({
        key: `q${q}.c${c}.d`,
        field: 'choiceDescription',
        question: q,
        choice: c,
        text: choice.meta?.description ?? '',
      })
    })
  })
  return texts
}

/**
 * The texts that changed between the ballot the voter saw and the current one, in ballot order. An edit of a published
 * vote keeps its questions and choices, so they are matched by position.
 */
export const ballotTextChanges = (seen: VotingProcessResponse, now: VotingProcessResponse): BallotTextChange[] => {
  const after = ballotTexts(now)
  const changes: BallotTextChange[] = []
  for (const { text: before, ...where } of ballotTexts(seen).values()) {
    const current = after.get(where.key)
    if (current && current.text !== before) changes.push({ ...where, before, after: current.text })
  }
  return changes
}

/** When the vote's texts were last edited after it was published, for the voter's "Texts changed on …" note. */
export const ballotEditedAt = (election: VotingProcessResponse): string | undefined =>
  // Cast until the published SDK types `contentUpdatedAt` (isdk#80); then read it off the response type.
  (election as VotingProcessResponse & { contentUpdatedAt?: string }).contentUpdatedAt || undefined
