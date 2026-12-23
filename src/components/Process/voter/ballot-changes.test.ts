import { ballotEditedAt, ballotTextChanges } from './ballot-changes'
import { testElection } from './test-flow'

const edited = () => {
  const questions = structuredClone(testElection().questions)
  questions[1].title = { default: 'Question two' }
  questions[0].choices[1] = { ...questions[0].choices[1], meta: { description: 'Against the budget' } }
  return testElection({ title: { default: 'Assemblea General 2027' }, questions })
}

describe('ballotTextChanges', () => {
  it('lists each corrected text in ballot order with its place and both versions', () => {
    expect(ballotTextChanges(testElection(), edited())).toEqual([
      { key: 't', field: 'title', before: 'Assemblea General', after: 'Assemblea General 2027' },
      { key: 'q0.c1.d', field: 'choiceDescription', question: 0, choice: 1, before: '', after: 'Against the budget' },
      { key: 'q1.t', field: 'questionTitle', question: 1, before: 'Question 2', after: 'Question two' },
    ])
  })

  it('finds nothing when the texts read the same', () => {
    expect(ballotTextChanges(testElection(), testElection())).toEqual([])
  })

  it('reads the edit date the API serves, and none for a vote never edited', () => {
    expect(ballotEditedAt(testElection({ contentUpdatedAt: '2026-12-20T10:40:00Z' }))).toBe('2026-12-20T10:40:00Z')
    expect(ballotEditedAt(edited())).toBeUndefined()
  })
})
