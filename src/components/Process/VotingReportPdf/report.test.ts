import type {
  BallotProtocol,
  PublishedVotingProcessResponse,
  VotingProcessQuestion,
  VotingProcessQuestionResults,
  VotingProcessResultsResponse,
} from '@vocdoni/api-types'
import type { CountedQuestionResults } from '~utils/question-tally'
import { createElection, createQuestion, createQuestionResults, createResults } from './__fixtures__'
import { buildVotingReport } from './report'

type Results = Partial<VotingProcessResultsResponse>

const reportOf = (election: Partial<PublishedVotingProcessResponse> = {}, results: Results = {}) =>
  buildVotingReport({
    election: createElection(election),
    results: createResults(results),
    issuedAt: new Date('2026-01-03T10:00:00Z'),
  })

/** The report's only question, built from its type, protocol and tally. */
const questionOf = (
  question: Partial<VotingProcessQuestion>,
  results: Partial<VotingProcessQuestionResults & CountedQuestionResults>,
  census?: PublishedVotingProcessResponse['census']
) =>
  reportOf(
    { questions: [createQuestion(question)], ...(census ? { census } : {}) },
    { questions: [createQuestionResults(results)] }
  ).questions[0]

const ballot = (type: string, protocol: Partial<BallotProtocol>): Partial<VotingProcessQuestion> => ({
  type,
  ballotProtocol: { ...createQuestion().ballotProtocol, ...protocol } as BallotProtocol,
})

const weighted: PublishedVotingProcessResponse['census'] = {
  size: 3,
  weighted: true,
  totalWeight: 20,
  authFields: ['memberNumber'],
}
const options = (...names: string[]) => names.map((name, value) => ({ title: { default: name }, value }))

describe('buildVotingReport', () => {
  it('identifies the vote, its organization and when it was open', () => {
    const report = buildVotingReport({
      election: createElection(),
      results: createResults(),
      organizationName: 'Associació Demo',
      issuedAt: new Date('2026-01-03T10:00:00Z'),
      closedEarly: new Date('2026-01-01T12:00:00Z'),
    })

    expect(report).toMatchObject({
      title: 'Annual vote',
      organization: { name: 'Associació Demo', address: createElection().orgAddress },
      network: 'vocdoni/LTS/1.2',
      start: new Date('2026-01-01T10:00:00Z'),
      end: new Date('2026-01-01T12:00:00Z'),
      scheduledEnd: new Date('2026-01-02T10:00:00Z'),
    })
    expect(reportOf()).toMatchObject({
      organization: { name: createElection().orgAddress },
      end: new Date('2026-01-02T10:00:00Z'),
      scheduledEnd: undefined,
    })
  })

  it('names a vote without a title by its identifier', () => {
    expect(reportOf({ title: { default: ' ' } }).title).toBe(createElection().id)
  })

  describe('results', () => {
    it('gives each option its votes and its share of them', () => {
      expect(reportOf().questions[0]).toMatchObject({
        number: 1,
        title: 'Board continuity proposal',
        status: 'counted',
        unit: 'votes',
        voted: 10,
        total: 10,
        method: { type: 'single-choice', options: 2 },
        rows: [
          { kind: 'option', name: 'Approve', value: 7, share: 0.7 },
          { kind: 'option', name: 'Reject', value: 3, share: 0.3 },
        ],
      })
    })

    it('orders the options by votes, ties as on the ballot, and marks none of them', () => {
      const { rows } = questionOf({ choices: options('A', 'B', 'C', 'D') }, { results: [['2', '4', '2', '2']] })

      expect(rows.map(({ name }) => name)).toEqual(['B', 'A', 'C', 'D'])
      // Which option wins is for the organization to say: the data carries no position, winner or tie.
      expect(new Set(rows.flatMap((row) => Object.keys(row)))).toEqual(new Set(['kind', 'name', 'value', 'share']))
    })

    it('leaves the blank vote after the options, whatever its votes', () => {
      const choices = [...options('Approve', 'Reject'), { title: { default: '' }, value: 2, blank: true }]
      const { rows } = questionOf({ choices }, { results: [['1', '2', '7']] })

      expect(rows.map(({ kind, value }) => [kind, value])).toEqual([
        ['option', 2],
        ['option', 1],
        ['blank', 7],
      ])
    })

    it('says when nobody voted, when the votes were discarded and when the tally cannot be read', () => {
      expect(questionOf({}, { voteCount: 0, results: [['0', '0']] })).toMatchObject({ status: 'empty', total: 0 })
      // Members voted, with a weight of zero or giving no points: "nobody voted" would be false.
      expect(questionOf({}, { voteCount: 5, results: [['0', '0']] })).toMatchObject({ status: 'counted', total: 0 })
      expect(questionOf({ status: 'CANCELED' }, {})).toMatchObject({ status: 'canceled', rows: [] })
      // A legacy vote: no type and no ballot protocol, so its tally cannot be decoded.
      expect(questionOf({ type: '', ballotProtocol: undefined }, {})).toMatchObject({
        status: 'unreadable',
        method: undefined,
        rows: [],
      })
    })

    it('links each question to its own public record, where the network has an explorer', () => {
      expect(reportOf().questions[0].explorerUrl).toContain(createQuestion().upstreamId)
      expect(reportOf({ chainId: 'unknown/1' }).questions[0].explorerUrl).toBeUndefined()
      expect(questionOf({ upstreamId: undefined }, {}).explorerUrl).toBeUndefined()
    })
  })

  describe('multiple choice', () => {
    const twoPicks = { maxCount: 2, uniqueValues: true }
    const choices = options('Climate', 'Housing')

    it('gives the share of the votes and of the voters, and counts the picks left unused', () => {
      // Two slots per ballot; the columns past the last option hold the slots left unmarked.
      const results = [
        ['4', '0', '1'],
        ['0', '3', '2'],
      ]
      const question = questionOf({ choices, ...ballot('multichoice', { ...twoPicks, maxValue: 2 }) }, { results })

      expect(question.total).toBe(10)
      expect(question.rows).toEqual([
        { kind: 'option', name: 'Climate', value: 4, share: 0.4, baseShare: 0.4 },
        { kind: 'option', name: 'Housing', value: 3, share: 0.3, baseShare: 0.3 },
        { kind: 'unused', name: '', value: 3, share: 0.3 },
      ])
    })

    it('has no row for unused picks when the ballot leaves no room for them', () => {
      const results = [
        ['6', '4'],
        ['4', '6'],
      ]
      const question = questionOf({ choices, ...ballot('multichoice', { ...twoPicks, maxValue: 1 }) }, { results })

      expect(question.rows.map(({ kind }) => kind)).toEqual(['option', 'option'])
      expect(question.total).toBe(20)
    })
  })

  describe('questions answered with points', () => {
    const choices = options('Library', 'Roof')
    const budget = { choices, ...ballot('budget', { maxCount: 2, maxValue: 0, maxTotalCost: 10 }) }
    const perField = [['14'], ['6']]

    it('adds up the points of a ranking, and tells how many the first option of a ballot gets', () => {
      const ranked = { choices, ...ballot('ranked', { maxCount: 2, maxValue: 5, uniqueValues: true }) }
      const results = [
        ['1', '3'],
        ['3', '1'],
      ]

      expect(questionOf(ranked, { voteCount: 4, results })).toMatchObject({
        unit: 'points',
        method: { type: 'ranked', amount: 1 },
        rows: [
          { name: 'Library', value: 3, share: 0.75 },
          { name: 'Roof', value: 1, share: 0.25 },
        ],
        total: 4,
        weightedPoints: false,
      })
    })

    it('adds up the points of a budget', () => {
      expect(questionOf(budget, { voteCount: 2, results: perField })).toMatchObject({
        unit: 'points',
        method: { type: 'budget', amount: 10 },
        rows: [{ value: 14, share: 0.7 }, { value: 6 }],
        total: 20,
        weightedPoints: false,
      })
    })

    it('marks the points a weighted census multiplies, which are not those of the ballots', () => {
      const fromWeight = ballot('budget', { maxCount: 2, maxValue: 0, costFromWeight: true })

      expect(questionOf(budget, { voteCount: 2, results: perField }, weighted).weightedPoints).toBe(true)
      expect(questionOf({ choices, ...fromWeight }, { voteCount: 2, results: perField }, weighted)).toMatchObject({
        weightedPoints: false,
        method: { amount: undefined },
      })
    })
  })

  describe('conditions of the vote', () => {
    const [secret, live] = [true, false].map((secretUntilTheEnd, index) =>
      createQuestion({ id: `question-${index + 1}`, secretUntilTheEnd })
    )

    it('leaves out what the data does not settle', () => {
      expect(reportOf({ questions: [createQuestion({ ballotProtocol: undefined })] }).maxVoteOverwrites).toBeUndefined()
      expect(reportOf({ questions: [secret, live] }).hiddenUntilEnd).toBeUndefined()
      expect(reportOf({ questions: [secret] }).hiddenUntilEnd).toBe(true)
      expect(reportOf({ questions: [live] }).hiddenUntilEnd).toBe(false)
    })
  })

  describe('turnout', () => {
    const turnoutOf = (questions: number, results: Results, election: Partial<PublishedVotingProcessResponse> = {}) => {
      const ids = Array.from({ length: questions }, (_, index) => `question-${index + 1}`)
      const { voteCount } = results
      return reportOf(
        { questions: ids.map((id) => createQuestion({ id })), ...election },
        { questions: ids.map((questionId) => createQuestionResults({ questionId, voteCount })), ...results }
      ).turnout
    }

    it('is the members who identified, voting or not, however many questions there are', () => {
      const served = { voteCount: 10, identifiedUsers: 15 }
      const figures = { tookPart: { count: 15, share: 0.15 }, absent: { count: 85, share: 0.85 } }

      expect(turnoutOf(1, served)).toEqual(figures)
      expect(turnoutOf(3, served)).toEqual(figures)
      expect(turnoutOf(2, { voteCount: 0, identifiedUsers: 15 })).toEqual(figures)
    })

    it('comes from the process read when the results read lacks it', () => {
      const process = { results: { voteCount: 10, identifiedUsers: 12 } }
      expect(turnoutOf(1, { voteCount: 10 }, process)?.tookPart.count).toBe(12)
    })

    it('is left out without a full count of who identified', () => {
      expect(turnoutOf(1, { voteCount: 10 })).toBeUndefined()
      expect(turnoutOf(2, { voteCount: 10, identifiedUsers: 0 })).toBeUndefined()
      expect(turnoutOf(2, { voteCount: 10, identifiedUsers: 9 })).toBeUndefined()
    })

    it('has no share of a census that is unknown, or smaller than the members who took part', () => {
      const served = { voteCount: 10, identifiedUsers: 15 }
      const figures = { tookPart: { count: 15, share: null } }

      expect(turnoutOf(1, served, { census: undefined })).toEqual(figures)
      expect(turnoutOf(1, served, { census: { size: 14 } })).toEqual(figures)
    })
  })

  describe('abstention of a question', () => {
    it('counts the identified members who did not vote on it', () => {
      expect(questionOf({}, { voteCount: 181, identifiedUsers: 201 })).toMatchObject({
        identified: {
          count: 201,
          voted: { count: 181, share: 181 / 201 },
          abstention: { count: 20, share: 20 / 201 },
        },
      })
      expect(questionOf({}, { abstentions: 0 })).toMatchObject({ identified: { count: 10, abstention: { count: 0 } } })
    })

    it('is left out when the identified members are not served, are fewer than the votes, or were none', () => {
      expect(questionOf({}, {})).not.toHaveProperty('identified')
      expect(questionOf({}, { identifiedUsers: 4 })).not.toHaveProperty('identified')
      expect(questionOf({}, { voteCount: 0, identifiedUsers: 0 })).not.toHaveProperty('identified')
    })

    it('comes from the process read when the results read has none, once that is final', () => {
      const abstentionOf = (finalResults: boolean) => {
        const carried: CountedQuestionResults = { ...createQuestionResults(), identifiedUsers: 13, finalResults }
        return questionOf({ results: carried }, {}).identified?.abstention.count
      }

      expect(abstentionOf(true)).toBe(3)
      expect(abstentionOf(false)).toBeUndefined()
    })
  })

  describe('weighted census', () => {
    it('tells the members who voted from the weight they cast', () => {
      const report = reportOf(
        { census: weighted },
        { questions: [createQuestionResults({ voteCount: 2, results: [['7', '3']] })] }
      )

      expect(report.questions[0]).toMatchObject({ unit: 'weight', voted: 2, weight: { count: 10, share: 0.5 } })
      // Of the weight cast, and of the weight of the whole census.
      expect(report.questions[0].rows[0]).toMatchObject({ value: 7, share: 0.7, baseShare: 0.35 })
    })

    it.each([
      [
        'a multiple choice with unused picks',
        { ...ballot('multichoice', { maxCount: 2, maxValue: 2, uniqueValues: true }) },
        [
          ['7', '3', '0'],
          ['0', '0', '10'],
        ],
      ],
      [
        'an approval',
        { ...ballot('approval', { maxCount: 2 }) },
        [
          ['3', '7'],
          ['8', '2'],
        ],
      ],
    ])('counts the weight of each ballot of %s once', (_, question, results) => {
      expect(questionOf(question, { voteCount: 2, results }, weighted).weight?.count).toBe(10)
    })

    it('leaves out a weight it cannot know: the cast one of a budget, or the total of a list read', () => {
      const budget = ballot('budget', { maxCount: 2, maxValue: 0, maxTotalCost: 20, costFromWeight: true })
      const results = [
        ['0', '14'],
        ['0', '6'],
      ]
      const question = questionOf(budget, { voteCount: 2, results }, weighted)
      expect(question).not.toHaveProperty('weight')
      expect(question.rows[0]).not.toHaveProperty('baseShare')

      const { questions } = reportOf({ census: { ...weighted, totalWeight: undefined } })
      expect(questions[0]).not.toHaveProperty('weight')
      expect(questions[0].rows[0]).not.toHaveProperty('baseShare')
    })
  })
})
