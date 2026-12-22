import type {
  BallotProtocol,
  PublishedVotingProcessResponse,
  VotingProcessQuestion,
  VotingProcessQuestionResults,
} from '@vocdoni/api-types'
import ca from '~i18n/locales/ca/common.json'
import en from '~i18n/locales/en/common.json'
import fr from '~i18n/locales/fr/common.json'
import { createTestI18n } from '~src/test-utils'
import type { CountedQuestionResults } from '~utils/question-tally'
import { createElection, createQuestion, createQuestionResults, createResults } from './__fixtures__'
import { buildVotingReport } from './report'
import { createReportFormat, printableText } from './report-format'
import { createReportText } from './report-text'

const translations = { ca, en, fr }

type Options = {
  election?: Partial<PublishedVotingProcessResponse>
  results?: Parameters<typeof createResults>[0]
  closedEarly?: Date
  language?: keyof typeof translations
}

const textOf = async ({ election, results, closedEarly, language = 'en' }: Options = {}) => {
  const { t } = await createTestI18n({ lng: language, resources: { [language]: { common: translations[language] } } })
  const report = buildVotingReport({
    election: createElection(election),
    results: createResults(results),
    closedEarly,
    issuedAt: new Date('2026-01-03T10:00:05Z'),
  })
  const text = createReportText(report, t, createReportFormat(t, language, 'Europe/Madrid'))
  return {
    ...text,
    question: report.questions[0],
    technicalValue: (label: string) => text.technical.rows.find((row) => row.label === label)?.value,
    turnoutOf: (label: string) => {
      const row = text.turnout.rows.find((entry) => entry.label === label)
      return row && [row.qualifier, row.count, row.share, row.base].filter(Boolean).join(' ')
    },
  }
}

const twoQuestions = {
  election: { questions: [createQuestion(), createQuestion({ id: 'question-2' })] },
  results: { questions: [createQuestionResults(), createQuestionResults({ questionId: 'question-2' })] },
}

describe('createReportText', () => {
  it('sums up when the vote was open, its census and its questions, in one time zone', async () => {
    expect((await textOf()).summary).toBe(
      'Vote open: January 1, 2026, 11:00 – January 2, 2026, 11:00 (UTC+1). Census: 100 members. 1 question.'
    )
    expect((await textOf({ election: { endDate: '2026-01-01T12:30:00Z' } })).summary).toContain(
      'Vote open: January 1, 2026, 11:00 to 13:30 (UTC+1).'
    )
    // Open across a clock change: each end carries its own offset.
    const spring = { startDate: '2026-03-28T10:00:00Z', endDate: '2026-03-30T10:00:00Z' }
    expect((await textOf({ election: spring })).summary).toContain(
      'March 28, 2026, 11:00 (UTC+1) – March 30, 2026, 12:00 (UTC+2)'
    )
  })

  it('says a vote closed early was open until it closed, not until its scheduled end', async () => {
    const { summary, technicalValue } = await textOf({ closedEarly: new Date('2026-01-01T12:00:00Z') })

    expect(summary).toContain('Vote open: January 1, 2026, 11:00 to 13:00 (UTC+1).')
    expect(technicalValue('Closing')).toBe('January 1, 2026, 13:00:00 (UTC+1) · 2026-01-01T12:00:00Z')
    expect(technicalValue('Scheduled closing')).toBe('January 2, 2026, 11:00:00 (UTC+1) · 2026-01-02T10:00:00Z')
    expect((await textOf()).technicalValue('Scheduled closing')).toBeUndefined()
  })

  it('says nothing of a census whose size is unknown', async () => {
    const { summary, turnout, turnoutOf } = await textOf({ election: { census: undefined } })

    expect(summary).not.toContain('Census')
    expect(turnout.rows).toHaveLength(1)
    expect(turnoutOf('Voted')).toBe('10')
  })

  it("writes figures and dates in the report's language", async () => {
    const results = { voteCount: 1234, identifiedUsers: 1500, questions: [createQuestionResults({ voteCount: 1234 })] }
    const election = { census: { size: 4812 } }
    const catalan = await textOf({ language: 'ca', election, results })
    const french = await textOf({ language: 'fr', election, results })

    expect(catalan.issuedOn).toBe("Data d'emissió: 3 de gener de 2026")
    expect(catalan.turnoutOf('Han votat')).toBe('1.234 25,64% del cens')
    expect(french.turnoutOf('Ont voté')).toBe('1\u202f234 25,64\u00a0% des inscrits')
  })

  it('gives the turnout as exact figures with one question and as bounds with several', async () => {
    const served = { voteCount: 10, identifiedUsers: 15 }
    const one = await textOf({ results: served })
    const two = await textOf({ election: twoQuestions.election, results: { ...twoQuestions.results, ...served } })

    expect(one.turnoutOf('Voted')).toBe('10 10.00% of the census')
    expect(one.turnoutOf('Abstention among those identified')).toBe('5 33.33% of those identified')
    expect(one.turnoutOf('Abstention over the census')).toBe('90 90.00% of the census')
    expect(one.turnout.note).not.toContain('maximum')

    expect(two.turnoutOf('Voted')).toBe('at least 10 10.00% of the census')
    expect(two.turnoutOf('Abstention among those identified')).toBe('at most 5 33.33% of those identified')
    expect(two.turnout.note).toContain('the abstention is a maximum')
  })

  it('leaves out the identified members, and what explains them, when they are not served', async () => {
    const { turnout, results, question } = await textOf()

    expect(turnout.rows.map(({ label }) => label)).toEqual([
      'Members of the census',
      'Voted',
      'Abstention over the census',
    ])
    expect(turnout.note).toBe('')
    expect(results.turnout(question)).toBe('10 members voted.')
  })

  it('says who voted on a question and who abstained', async () => {
    const counted: VotingProcessQuestionResults & CountedQuestionResults = {
      ...createQuestionResults({ voteCount: 181 }),
      identifiedUsers: 201,
    }
    const { results, question } = await textOf({ results: { questions: [counted] } })

    expect(results.turnout(question)).toBe('181 of the 201 identified members voted. Abstention: 20 (9.95%).')
  })

  it('gives the weight cast on a weighted census', async () => {
    const census = { size: 3, weighted: true, totalWeight: 20 }
    const text = await textOf({
      election: { ...twoQuestions.election, census },
      results: {
        questions: [
          createQuestionResults({ voteCount: 2 }),
          createQuestionResults({ questionId: 'question-2', voteCount: 2, results: [['2', '3']] }),
        ],
      },
    })

    expect(text.turnoutOf('Total weight of the census')).toBe('20')
    expect(text.turnoutOf('Vote weight cast')).toBe('5–10 25.00%–50.00% of the census weight')
    expect(text.results.turnout(text.question)).toBe(
      '2 members voted. Vote weight cast: 10 of 20 (50.00% of the census weight).'
    )
    expect(text.results.columns(text.question)).toMatchObject({
      value: 'Weighted votes',
      share: '% of weight cast',
      baseShare: '% of census weight',
    })
    expect(text.results.note(text.question)).toBe('')
  })

  it.each<[string, Partial<BallotProtocol>, string]>([
    ['singlechoice', {}, 'Single choice. Each member picks one option.'],
    ['multichoice', { maxCount: 2, maxValue: 3, uniqueValues: true }, 'up to 2 options.'],
    ['approval', { maxCount: 3 }, 'Each member can approve any number of options.'],
    ['ranked', { maxCount: 3, maxValue: 2, uniqueValues: true }, 'the first option gets 2 points'],
    ['budget', { maxCount: 3, maxValue: 0, maxTotalCost: 10 }, 'shares out 10 points among the 3 options'],
    ['budget', { maxCount: 3, maxValue: 0, costFromWeight: true }, 'shares out points among the 3 options'],
    ['quadratic', { maxCount: 3, maxValue: 0, maxTotalCost: 12, costExponent: 2 }, 'spends 12 credits'],
  ])('explains how a %s question is answered (%o)', async (type, protocol, expected) => {
    const question: Partial<VotingProcessQuestion> = {
      type,
      ballotProtocol: { ...createQuestion().ballotProtocol, ...protocol } as BallotProtocol,
      choices: ['A', 'B', 'C'].map((name, value) => ({ title: { default: name }, value })),
    }
    const { results, question: built } = await textOf({ election: { questions: [createQuestion(question)] } })
    const method = results.method(built)

    expect(`${method?.name} ${method?.rule}`).toContain(expected)
  })

  it('records the conditions of the vote', async () => {
    const protocol = { ...createQuestion().ballotProtocol, maxVoteOverwrites: 2 } as BallotProtocol
    const { technicalValue } = await textOf({
      election: {
        census: { size: 100, authFields: ['memberNumber'], twoFaFields: ['email'] },
        questions: [createQuestion({ ballotProtocol: protocol, secretUntilTheEnd: true })],
      },
    })

    expect(technicalValue('Identification of members')).toBe('Member number · One-time code sent by email')
    expect(technicalValue('Changing a vote')).toBe('A vote could be changed up to 2 times')
    expect(technicalValue('Results during the vote')).toBe('Hidden until it closed')

    const defaults = await textOf({ election: { census: { size: 100 } } })
    expect(defaults.technicalValue('Identification of members')).toBe('Not on record')
    expect(defaults.technicalValue('Changing a vote')).toBe('A vote could not be changed once cast')
    expect(defaults.technicalValue('Results during the vote')).toBe('Visible live')
  })

  it('says that a weighted census multiplies the points', async () => {
    const ranked = createQuestion({
      type: 'ranked',
      ballotProtocol: { ...createQuestion().ballotProtocol, maxCount: 2, maxValue: 1 } as BallotProtocol,
    })
    const results = {
      questions: [
        createQuestionResults({
          results: [
            ['3', '7'],
            ['7', '3'],
          ],
        }),
      ],
    }
    const noteOf = async (census: PublishedVotingProcessResponse['census']) => {
      const text = await textOf({ election: { census, questions: [ranked] }, results })
      return text.results.note(text.question)
    }

    expect(await noteOf({ size: 3, weighted: true, totalWeight: 20 })).toContain('multiplied by their weight')
    expect(await noteOf({ size: 3 })).toBe('')
  })

  it('points to the public record of the vote only where there is one', async () => {
    expect((await textOf()).verification.intro).toContain('scan the QR code')
    expect((await textOf({ election: { chainId: 'unknown/1' } })).verification.intro).toBe(
      'This network has no public explorer.'
    )
  })
})

describe('printableText', () => {
  it('keeps what the fonts can draw and marks what they lack', () => {
    expect(printableText('L’Àngel · Ελλάδα · Йога «10 €»')).toBe('L’Àngel · Ελλάδα · Йога «10 €»')
    // Decomposed accents are put back together first.
    expect(printableText('Votacio\u0301')).toBe('Votació')
    expect(printableText('東京 A')).toBe('?? A')
    expect(printableText('Festa 🎉 major 👩‍🌾')).toBe('Festa major')
    // Dropping these would make two options read alike.
    expect(printableText('≤ 100 €')).toBe('<= 100 €')
    expect(printableText('≥ 100 €')).toBe('>= 100 €')
    expect(printableText('co\u2011op ≈ 3')).toBe('co-op ? 3')
    expect(printableText('two\n\tlines')).toBe('two lines')
  })
})
