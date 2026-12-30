import { ballotEditedAt, ballotImageChanges, ballotTextChanges, changedWords } from './ballot-changes'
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

describe('ballotImageChanges', () => {
  const withImage = (image: unknown) => {
    const questions = structuredClone(testElection().questions)
    questions[0].choices[0] = { ...questions[0].choices[0], meta: { image } as never }
    return testElection({ header: 'https://h/a.png', questions })
  }
  const hashes = { 'https://h/a.png': 'aa', 'https://i/1.png': '11' }

  it('reports an image moved to another URL, with no text change', () => {
    const seen = withImage({ default: 'https://i/1.png' })
    const now = withImage({ default: 'https://i/2.png' })
    expect(ballotTextChanges(seen, now)).toEqual([])
    expect(ballotImageChanges(seen, now, hashes, hashes)).toEqual([
      {
        key: 'q0.c0.default',
        field: 'choiceImage',
        image: true,
        question: 0,
        choice: 0,
        before: 'https://i/1.png',
        after: 'https://i/2.png',
      },
    ])
  })

  it('reports new bytes committed under the same URL', () => {
    const ballot = withImage('https://i/1.png')
    expect(ballotImageChanges(ballot, ballot, hashes, { ...hashes, 'https://h/a.png': 'bb' })).toEqual([
      { key: 'h', field: 'header', image: true, before: 'https://h/a.png', after: 'https://h/a.png' },
    ])
  })

  it('does not report a same-URL image whose hash is not known on both sides', () => {
    const ballot = withImage('https://i/1.png')
    expect(ballotImageChanges(ballot, ballot, {}, hashes)).toEqual([])
    expect(ballotImageChanges(ballot, ballot, hashes, hashes)).toEqual([])
  })
})

describe('changedWords', () => {
  it.each([
    ['Approve the 2025 accounts?', 'Approve the accounts of 2025?', ['Approve the ', 'accounts of 2025?', '']],
    ['Núria Font Serra', 'Núria Font i Serra', ['Núria Font ', 'i ', 'Serra']],
    ['The same words twice', 'The same words', ['The same words', '', '']],
    ['', 'All new', ['', 'All new', '']],
  ])('marks what differs from %j to %j', (before, after, parts) => {
    expect(changedWords(before, after)).toEqual(parts)
  })
})
