import type { VotingProcessQuestion } from '@vocdoni/api-types'
import { abstentionsOf, type CountedQuestionResults, tallyOf, visibleChoices, withServedCounts } from './question-tally'

// A secret multiple choice with minChoices 2 stores its blank as a group of two copies, both marked by a blank vote.
const grouped = {
  id: 'q1',
  type: 'multichoice',
  typeSetup: { maxChoices: 2, minChoices: 2, uniqueChoices: false },
  ballotProtocol: {
    maxCount: 5,
    maxValue: 1,
    uniqueValues: false,
    costExponent: 1,
    maxTotalCost: 2,
    costFromWeight: false,
    maxVoteOverwrites: 0,
  },
  choices: [
    { title: { default: 'A' }, value: 0 },
    { title: { default: 'B' }, value: 1 },
    { title: { default: 'C' }, value: 2 },
    { title: { default: 'Blank vote' }, value: 3, blank: true },
    { title: { default: 'Blank vote' }, value: 4, blank: true },
  ],
} as unknown as VotingProcessQuestion

describe('visibleChoices', () => {
  it('shows a blank group as its first blank', () => {
    expect(visibleChoices(grouped.choices).map((choice) => choice.value)).toEqual([0, 1, 2, 3])
  })

  it('keeps a question with one blank or none as it is', () => {
    const choices = grouped.choices.slice(0, 4)
    expect(visibleChoices(choices)).toEqual(choices)
    expect(visibleChoices(choices.slice(0, 3))).toEqual(choices.slice(0, 3))
  })
})

describe('tallyOf', () => {
  it('counts a blank group once, in one row', () => {
    const tally = tallyOf(grouped, {
      voteCount: 8,
      results: [
        ['5', '3'],
        ['6', '2'],
        ['7', '1'],
        ['6', '2'],
        ['6', '2'],
      ],
    })

    expect(tally?.map(({ key, votes }) => [key, votes])).toEqual([
      ['0', 3],
      ['1', 2],
      ['2', 1],
      ['3', 2],
    ])
  })
})

describe('abstentionsOf', () => {
  it('counts the identified users who did not vote', () => {
    expect(abstentionsOf({ voteCount: 181, identifiedUsers: 188 })).toBe(7)
  })

  it('clamps to zero when more people voted than were identified', () => {
    expect(abstentionsOf({ voteCount: 10, identifiedUsers: 8 })).toBe(0)
  })

  it('prefers identifiedUsers over a legacy abstentions count', () => {
    expect(abstentionsOf({ voteCount: 181, identifiedUsers: 188, abstentions: 2 })).toBe(7)
  })

  it('reads a legacy abstentions count, zero included', () => {
    expect(abstentionsOf({ voteCount: 5, abstentions: 4 })).toBe(4)
    expect(abstentionsOf({ voteCount: 5, abstentions: 0 })).toBe(0)
  })

  it('cannot tell without voteCount and without a legacy count', () => {
    expect(abstentionsOf({ identifiedUsers: 9 })).toBeUndefined()
  })

  it('is undefined without results', () => {
    expect(abstentionsOf(undefined)).toBeUndefined()
    expect(abstentionsOf(null)).toBeUndefined()
    expect(abstentionsOf({})).toBeUndefined()
  })
})

describe('withServedCounts', () => {
  const served: CountedQuestionResults = {
    voteCount: 9,
    results: [['3', '2']],
    blankVotes: '2',
    identifiedUsers: 12,
    abstentions: 0,
  }

  it('fills the blank votes and the abstentions derived from the served counters', () => {
    const merged = withServedCounts({ voteCount: 5, results: [] }, served)

    expect(merged).toEqual({ voteCount: 5, results: [], blankVotes: '2', abstentions: 3 })
    expect(abstentionsOf(merged)).toBe(3)
  })

  it('never subtracts the served identified users from the results own voteCount', () => {
    const merged = withServedCounts({ voteCount: 11 }, { voteCount: 2, identifiedUsers: 12 })

    expect(abstentionsOf(merged)).toBe(10)
    expect(merged?.voteCount).toBe(11)
  })

  it('keeps the results own counts, legacy ones included', () => {
    const own: CountedQuestionResults = { voteCount: 5, blankVotes: '1', identifiedUsers: 7 }
    const legacy: CountedQuestionResults = { voteCount: 5, abstentions: 4 }

    expect(abstentionsOf(withServedCounts(own, served))).toBe(2)
    expect(abstentionsOf(withServedCounts(legacy, served))).toBe(4)
  })

  it('returns the same results when nothing was missing', () => {
    const own: CountedQuestionResults = { voteCount: 5, blankVotes: '1', identifiedUsers: 7, abstentions: 3 }

    expect(withServedCounts(own, served)).toBe(own)
    expect(withServedCounts(own)).toBe(own)
  })

  it('works without results', () => {
    expect(withServedCounts(undefined, served)).toEqual({ blankVotes: '2', abstentions: 3 })
    expect(withServedCounts(undefined, undefined)).toBeUndefined()
  })
})
