import type { VotingProcessQuestion } from '@vocdoni/api-types'
import { tallyOf, visibleChoices } from './question-tally'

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
