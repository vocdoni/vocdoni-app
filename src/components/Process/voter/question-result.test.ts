import type { VotingProcessQuestion, VotingProcessResponse } from '@vocdoni/api-types'
import { questionResultShown } from './question-result'
import type { RoomCast } from './voter-flow'
import type { QuestionState } from '~utils/vote-state'

const question = (over: Record<string, unknown> = {}) =>
  ({
    id: 'q1',
    title: { default: 'Question 1' },
    choices: [
      { title: { default: 'Yes' }, value: 0 },
      { title: { default: 'No' }, value: 1 },
    ],
    type: 'singlechoice',
    metadata: { voterResults: 'shown' },
    results: { voteCount: 3, results: [['2', '1']] },
    ...over,
  }) as unknown as VotingProcessQuestion

const vote = (q: VotingProcessQuestion, initialStatus?: 'PAUSED') =>
  ({ questions: [q], ...(initialStatus ? { initialStatus } : {}) }) as unknown as VotingProcessResponse

const shown = (q: VotingProcessQuestion, state: QuestionState, cast: RoomCast, initialStatus?: 'PAUSED') =>
  questionResultShown(vote(q, initialStatus), q, { state, cast })

describe('questionResultShown', () => {
  it('shows a closed question with a public tally, voted or not', () => {
    expect(shown(question(), 'closed', 'none', 'PAUSED')).toBe(true)
    expect(shown(question(), 'closed', 'recorded', 'PAUSED')).toBe(true)
  })

  it('shows an open or paused question only once the voter’s vote is on chain', () => {
    expect(shown(question(), 'open', 'recorded')).toBe(true)
    expect(shown(question(), 'paused', 'recorded', 'PAUSED')).toBe(true)
    for (const cast of ['none', 'pending', 'unknown', 'lost', 'authorised', 'late'] as RoomCast[]) {
      expect(shown(question(), 'open', cast)).toBe(false)
    }
  })

  it('never shows a question the voter can still vote', () => {
    expect(shown(question(), 'open', 'none')).toBe(false)
    expect(shown(question(), 'toOpen', 'none', 'PAUSED')).toBe(false)
  })

  it('shows nothing when the creator hid the results', () => {
    expect(shown(question({ metadata: { voterResults: 'hidden' } }), 'closed', 'recorded')).toBe(false)
  })

  it('shows nothing for a secret question until its tally is final', () => {
    const secret = { secretUntilTheEnd: true }
    expect(shown(question(secret), 'closed', 'recorded')).toBe(false)
    const final = question({ ...secret, results: { voteCount: 3, results: [['2', '1']], finalResults: true } })
    expect(shown(final, 'closed', 'recorded')).toBe(true)
  })

  it('shows nothing for a question with no votes', () => {
    expect(shown(question({ results: { voteCount: 0 } }), 'closed', 'none')).toBe(false)
  })

  it('a vote that predates the choice shows its results unless it started paused', () => {
    const legacy = question({ metadata: {} })
    expect(shown(legacy, 'open', 'recorded')).toBe(true)
    expect(shown(legacy, 'closed', 'none', 'PAUSED')).toBe(false)
    expect(shown(legacy, 'open', 'recorded', 'PAUSED')).toBe(false)
  })
})
