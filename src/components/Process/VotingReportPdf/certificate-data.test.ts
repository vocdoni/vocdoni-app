import type {
  PublishedVotingProcessResponse,
  VotingProcessQuestionResults,
  VotingProcessResultsResponse,
} from '@vocdoni/api-types'
import type { CountedQuestionResults } from '~utils/question-tally'
import {
  PROCESS_ID,
  createElection,
  createQuestion,
  createQuestionResults,
  createResults,
  translate,
} from './__fixtures__'
import {
  buildCertificateData,
  canDownloadVotingReport,
  isVotingReportPending,
  resolveReportElection,
  resolveReportResults,
} from './certificate-data'

const FINAL = { voteCount: 10, finalResults: true, results: [['7', '3']] }
const LIVE = { voteCount: 10, finalResults: false, results: [['7', '3']] }
const canceled = (id: string) =>
  createQuestion({ id, status: 'CANCELED', results: { voteCount: 4, finalResults: true } })

const plainT = ((key: string, options?: { defaultValue?: string }) => options?.defaultValue ?? key) as never

describe('canDownloadVotingReport', () => {
  it('allows a published process whose questions all published their results', () => {
    expect(canDownloadVotingReport(createElection())).toBe(true)
    expect(
      canDownloadVotingReport(
        createElection({
          questions: [createQuestion({ id: 'q1' }), createQuestion({ id: 'q2' })],
        })
      )
    ).toBe(true)
  })

  it('rejects a process that stopped voting but has no tally to certify', () => {
    // An ended process may still be computing its results, and a canceled one never has any.
    expect(canDownloadVotingReport(createElection({ questions: [createQuestion({ status: 'ENDED' })] }))).toBe(false)
    expect(canDownloadVotingReport(createElection({ questions: [createQuestion({ status: 'CANCELED' })] }))).toBe(false)
  })

  it('rejects a process whose results are only partially computed', () => {
    // `computeProcessStatus` collapses a mix of ENDED and RESULTS to ENDED, so this is exactly
    // the case where a report would certify some questions with no tally at all.
    expect(
      canDownloadVotingReport(
        createElection({
          questions: [createQuestion({ id: 'q1', status: 'RESULTS' }), createQuestion({ id: 'q2', status: 'ENDED' })],
        })
      )
    ).toBe(false)
  })

  // The stored status can trail the chain by minutes (over five after ending a vote by hand).
  it.each(['ONGOING', 'ENDED', 'PAUSED'] as const)('allows a final tally while the status still says %s', (status) => {
    expect(canDownloadVotingReport(createElection({ questions: [createQuestion({ status, results: FINAL })] }))).toBe(
      true
    )
  })

  it('waits for the last question when they finish at different times', () => {
    const questions = [
      createQuestion({ id: 'q1', status: 'ENDED', results: FINAL }),
      createQuestion({ id: 'q2', status: 'ENDED', results: LIVE }),
    ]
    expect(canDownloadVotingReport(createElection({ questions }))).toBe(false)
  })

  it('rejects a question marked final with no tally to read, which is how the chain marks a canceled one', () => {
    const results = { voteCount: 4, finalResults: true }
    expect(canDownloadVotingReport(createElection({ questions: [createQuestion({ status: 'ENDED', results })] }))).toBe(
      false
    )
    expect(canDownloadVotingReport(createElection({ questions: [canceled('q1'), canceled('q2')] }))).toBe(false)
  })

  it('does not wait for a canceled question beside others that have their tally', () => {
    const questions = [createQuestion({ id: 'q1', status: 'ENDED', results: FINAL }), canceled('q2')]
    expect(canDownloadVotingReport(createElection({ questions }))).toBe(true)
  })

  it('rejects ongoing, paused, draft, and non-process values', () => {
    expect(canDownloadVotingReport(createElection({ questions: [createQuestion({ status: 'ONGOING' })] }))).toBe(false)
    expect(canDownloadVotingReport(createElection({ questions: [createQuestion({ status: 'PAUSED' })] }))).toBe(false)
    expect(canDownloadVotingReport({ ...createElection(), published: false })).toBe(false)
    expect(canDownloadVotingReport({ some: 'record' })).toBe(false)
    expect(canDownloadVotingReport(null)).toBe(false)
  })
})

describe('isVotingReportPending', () => {
  it('is true only while an ended process is still computing its tallies', () => {
    expect(isVotingReportPending(createElection({ questions: [createQuestion({ status: 'ENDED' })] }))).toBe(true)
    // Mixed ENDED/RESULTS collapses to ENDED — some questions have no tally yet.
    expect(
      isVotingReportPending(
        createElection({
          questions: [createQuestion({ id: 'q1', status: 'RESULTS' }), createQuestion({ id: 'q2', status: 'ENDED' })],
        })
      )
    ).toBe(true)
  })

  it('is false once results are in, and for processes that will never have any', () => {
    expect(isVotingReportPending(createElection())).toBe(false)
    // A canceled process never produces a tally, so promising a report would be a lie.
    expect(isVotingReportPending(createElection({ questions: [createQuestion({ status: 'CANCELED' })] }))).toBe(false)
    const beforeEnd = new Date('2026-01-02T09:00:00Z')
    const open = createElection({ questions: [createQuestion({ status: 'ONGOING' })] })
    expect(isVotingReportPending(open, beforeEnd)).toBe(false)
    expect(isVotingReportPending({ ...createElection(), published: false })).toBe(false)
    expect(isVotingReportPending(null)).toBe(false)
  })

  it('is true past the scheduled end, whatever the statuses still say', () => {
    const afterEnd = new Date('2026-01-02T10:00:01Z')
    const questions = [
      createQuestion({ id: 'q1', status: 'ONGOING' }),
      createQuestion({ id: 'q2', status: 'PAUSED' }),
      canceled('q3'),
    ]
    expect(isVotingReportPending(createElection({ questions }), afterEnd)).toBe(true)
  })
})

describe('buildCertificateData', () => {
  it('formats voting period timestamps with a single UTC suffix', () => {
    const data = buildCertificateData({
      election: createElection(),
      results: createResults(),
      t: plainT,
      now: new Date('2026-01-03T10:00:00Z'),
    })

    expect(data.issueDate).toBe('2026-01-03')
    expect(data.issueTime).toBe('10:00:00 UTC')

    const values = data.generalInformation
      .filter((field) => field.label.includes('Voting period'))
      .map((field) => field.value)

    expect(values).toEqual(['2026-01-01 10:00 UTC', '2026-01-02 10:00 UTC'])
  })

  it('reports the actual end alongside the configured one when stopped early', () => {
    // Stopped ahead of its 2026-01-02 schedule; the configured period still has to be certified.
    const data = buildCertificateData({
      election: createElection(),
      results: createResults(),
      t: plainT,
      now: new Date('2026-01-03T10:00:00Z'),
      earlyEndDate: new Date('2026-01-01T15:42:00Z'),
    })

    const period = data.generalInformation
      .filter((field) => field.label.includes('Voting period'))
      .map((field) => field.value)
    const actualEnd = data.generalInformation.find((field) => field.label === 'Actual end')

    expect(period).toEqual(['2026-01-01 10:00 UTC', '2026-01-02 10:00 UTC'])
    expect(actualEnd?.value).toBe('2026-01-01 15:42 UTC')
    expect(actualEnd?.helperText).toContain('stopped before its configured end')
  })

  it('omits the actual end row for a process that ran to its configured end', () => {
    const data = buildCertificateData({
      election: createElection(),
      results: createResults(),
      t: plainT,
      now: new Date('2026-01-03T10:00:00Z'),
      earlyEndDate: null,
    })

    const values = data.generalInformation
      .filter((field) => field.label.includes('Voting period'))
      .map((field) => field.value)

    expect(values).toEqual(['2026-01-01 10:00 UTC', '2026-01-02 10:00 UTC'])
    expect(data.generalInformation.some((field) => field.label === 'Actual end')).toBe(false)
  })

  it('includes visibility, infrastructure, and public identifiers in general information', () => {
    const data = buildCertificateData({
      election: createElection(),
      results: createResults(),
      t: plainT,
      now: new Date('2026-01-03T10:00:00Z'),
    })

    expect(data.generalInformation.find((field) => field.label === 'Process ID')?.value).toBe(PROCESS_ID)
    expect(data.generalInformation.find((field) => field.label === 'Process ID')?.helperText).toBe(
      'Unique public identifier of this voting process. It can be used to find and verify the process in the voting infrastructure.'
    )
    // The new model has no census root/URI, so the report carries no census reference
    expect(data.generalInformation.find((field) => field.label === 'Census reference')).toBeUndefined()
    expect(data.generalInformation.find((field) => field.label === 'Infrastructure')?.value).toBe('vocdoni/LTS/1.2')
    expect(data.generalInformation.find((field) => field.label === 'Results visibility')?.value).toBe('Live results')
    expect(data.generalInformation.find((field) => field.label === 'Vote overwrite')?.value).toBe('Disabled')
    expect(
      data.generalInformation.find((field) => field.label === 'Total number of eligible participants')?.value
    ).toBe('100')
    expect(data.censusParticipation.find((field) => field.label === 'Eligible voters')?.value).toBe('100')
    expect(data.censusParticipation.find((field) => field.label === 'Submitted ballots')?.value).toBe('10')
    expect(data.censusParticipation.find((field) => field.label === 'Voter participation')?.value).toBe('10.00%')
    expect(data.censusParticipation.find((field) => field.label === 'Counting basis')?.value).toBe('1 person, 1 vote')
  })

  it('links each question to its own on-chain process in the verification section', () => {
    const election = createElection({
      questions: [
        createQuestion(),
        createQuestion({ id: 'question-2', upstreamId: 'a39c69dabbf5335bd7d53130ad823a71b7ba9834' }),
      ],
    })

    const data = buildCertificateData({
      election,
      results: null,
      t: translate,
      now: new Date('2026-01-03T10:00:00Z'),
    })

    expect(data.verification).toEqual([
      {
        label: 'View in verification explorer — Question 1',
        value: 'https://explorer.vote/process/f39c69dabbf5335bd7d53130ad823a71b7ba9834',
        kind: 'link',
      },
      {
        label: 'View in verification explorer — Question 2',
        value: 'https://explorer.vote/process/a39c69dabbf5335bd7d53130ad823a71b7ba9834',
        kind: 'link',
      },
    ])
  })

  it('falls back to a not-available verification entry without on-chain ids or a known chain', () => {
    // A link on the wrong network is worse than none, so an unknown or missing chain links nowhere.
    const withoutIds = createElection({ questions: [createQuestion({ upstreamId: undefined })] })
    const unknownChain = createElection({ chainId: 'vocdoni/TEST/1' })
    const missingChain = createElection({ chainId: undefined })
    const verificationOf = (election: ReturnType<typeof createElection>) =>
      buildCertificateData({ election, results: null, t: plainT, now: new Date('2026-01-03T10:00:00Z') }).verification

    for (const election of [withoutIds, unknownChain, missingChain]) {
      expect(verificationOf(election)).toEqual([
        { label: 'View in verification explorer', value: 'Not available', kind: 'link' },
      ])
    }
  })

  it('combines the issuer provider and legal entity in the provider field', () => {
    const data = buildCertificateData({
      election: createElection(),
      results: createResults(),
      t: plainT,
      now: new Date('2026-01-03T10:00:00Z'),
    })

    expect(data.issuer).toEqual([
      { label: 'Provider', value: 'Vocdoni (Synergize SL)' },
      { label: 'Issuing date', value: '2026-01-03 10:00:00 UTC' },
    ])
  })

  it('describes enabled vote overwrites with the configured per-question limit', () => {
    const election = createElection({
      questions: [
        createQuestion({
          ballotProtocol: {
            costExponent: 1,
            costFromWeight: false,
            maxCount: 1,
            maxTotalCost: 0,
            maxValue: 1,
            maxVoteOverwrites: 10,
            uniqueValues: false,
          },
        }),
      ],
    })

    const data = buildCertificateData({
      election,
      results: null,
      t: translate,
      organizationName: 'Vocdoni',
      now: new Date('2026-05-12T12:00:00Z'),
    })

    expect(data.generalInformation.find((field) => field.label === 'Vote overwrite')?.value).toBe(
      'Enabled, up to 10 vote overwrites per voter'
    )
  })

  it('uses the revised census and voting process copy', () => {
    const data = buildCertificateData({
      election: createElection(),
      results: createResults(),
      t: translate,
      now: new Date('2026-01-03T10:00:00Z'),
    })

    expect(data.votingProcessIntro).toBe('The voting process Annual vote consisted of 1 questions.')
  })

  it('preserves result counts and percentages for the executive result table', () => {
    const data = buildCertificateData({
      election: createElection(),
      results: createResults(),
      t: translate,
      now: new Date('2026-01-03T10:00:00Z'),
    })

    expect(data.votingProcessQuestions[0]).toMatchObject({
      question: 'Board continuity proposal',
      totalVotes: '10',
      votingMethod: 'Single choice',
      submittedBallots: '10',
      choices: [
        { name: 'Approve', votes: '7', percentage: '70.0%', numericVotes: 7 },
        { name: 'Reject', votes: '3', percentage: '30.0%', numericVotes: 3 },
      ],
    })
  })

  it('reports the served blank votes, and leaves them out when not served', () => {
    const served = buildCertificateData({
      election: createElection(),
      results: createResults({
        questions: [{ ...createQuestionResults(), blankVotes: '3' }],
      }),
      t: translate,
      now: new Date('2026-01-03T10:00:00Z'),
    })
    const missing = buildCertificateData({
      election: createElection(),
      results: createResults(),
      t: translate,
      now: new Date('2026-01-03T10:00:00Z'),
    })

    expect(served.votingProcessQuestions[0]).toMatchObject({ blankVotes: '3' })
    expect(missing.votingProcessQuestions[0].blankVotes).toBeUndefined()
    expect(missing.votingProcessQuestions[0].identifiedTurnout).toBeUndefined()
  })

  it('reports the turnout and abstention among the identified members, or a legacy count', () => {
    const turnoutOf = (questionResults: VotingProcessQuestionResults & CountedQuestionResults) => {
      const { identifiedTurnout } = buildCertificateData({
        election: createElection(),
        results: createResults({ questions: [questionResults] }),
        t: translate,
        now: new Date('2026-01-03T10:00:00Z'),
      }).votingProcessQuestions[0]
      return identifiedTurnout && [identifiedTurnout.voted, identifiedTurnout.abstention]
    }
    const everyoneVoted = ['10 of the 10 identified members voted', 'Abstention: 0, 0.0%']

    // createQuestionResults has voteCount 10
    expect(turnoutOf({ ...createQuestionResults(), identifiedUsers: 12 })).toEqual([
      '10 of the 12 identified members voted',
      'Abstention: 2, 16.7%',
    ])
    // 20 of 201 is 9.9502%: rounded once, not to 9.95 and then down to 9.9
    expect(turnoutOf({ ...createQuestionResults(), voteCount: 181, identifiedUsers: 201 })?.[1]).toBe(
      'Abstention: 20, 10.0%'
    )
    expect(turnoutOf({ ...createQuestionResults(), identifiedUsers: 10 })).toEqual(everyoneVoted)
    // A login count below the votes never reads as more voters than identified members
    expect(turnoutOf({ ...createQuestionResults(), identifiedUsers: 4 })).toEqual(everyoneVoted)
    expect(turnoutOf({ ...createQuestionResults(), abstentions: 0 })).toEqual(everyoneVoted)
    expect(turnoutOf(createQuestionResults())).toBeUndefined()
    expect(turnoutOf({ ...createQuestionResults(), voteCount: 0, identifiedUsers: 0 })).toBeUndefined()
  })

  it('takes the abstentions from the process read when the results read has none, once they are final', () => {
    const [question] = createElection().questions
    const abstentionOf = (finalResults: boolean) => {
      const carried: CountedQuestionResults = { ...createQuestionResults(), identifiedUsers: 13, finalResults }
      return buildCertificateData({
        election: createElection({ questions: [{ ...question, results: carried }] }),
        results: createResults(),
        t: translate,
        now: new Date('2026-01-03T10:00:00Z'),
      }).votingProcessQuestions[0].identifiedTurnout?.abstention
    }

    expect(abstentionOf(true)).toBe('Abstention: 3, 23.1%')
    expect(abstentionOf(false)).toBeUndefined()
  })

  describe('overall abstention', () => {
    const report = (
      questions: number,
      results: Partial<VotingProcessResultsResponse>,
      election: Partial<PublishedVotingProcessResponse> = {}
    ) => {
      const ids = Array.from({ length: questions }, (_, index) => `question-${index + 1}`)
      const data = buildCertificateData({
        election: createElection({ questions: ids.map((id) => createQuestion({ id })), ...election }),
        results: createResults({
          questions: ids.map((questionId) => createQuestionResults({ questionId })),
          ...results,
        }),
        t: translate,
        now: new Date('2026-01-03T10:00:00Z'),
      })
      const valueOf = (label: string) => data.censusParticipation.find((field) => field.label === label)?.value
      return {
        identified: valueOf('Identified members'),
        amongIdentified: valueOf('Abstention among those identified'),
        overCensus: valueOf('Abstention over the census'),
        notes: data.censusParticipationLead,
      }
    }

    it('is exact with one question', () => {
      const { notes, ...figures } = report(1, { voteCount: 10, identifiedUsers: 15 })

      expect(figures).toEqual({ identified: '15', amongIdentified: '5 (33.33%)', overCensus: '90 (90.00%)' })
      expect(notes).toContain('Identified members are those whose credentials were accepted on the voting page.')
      expect(notes).not.toContain('at most')
    })

    it('is a ceiling with several questions, as the votes are a floor of who voted', () => {
      const { notes, ...figures } = report(2, { voteCount: 10, identifiedUsers: 15 })

      expect(figures).toEqual({
        identified: '15',
        amongIdentified: 'At most 5 (33.33%)',
        overCensus: 'At most 90 (90.00%)',
      })
      expect(notes).toContain('it is at most the figure shown')
    })

    it('is exact with several questions when nobody voted, or when nobody is left to abstain', () => {
      const nobody = report(2, { voteCount: 0, identifiedUsers: 5 })
      expect(nobody.amongIdentified).toBe('5 (100.00%)')
      expect(nobody.overCensus).toBe('100 (100.00%)')
      expect(nobody.notes).not.toContain('at most')

      expect(report(2, { voteCount: 10, identifiedUsers: 8 })).toMatchObject({
        identified: '10',
        amongIdentified: '0 (0.00%)',
      })
    })

    it('leaves out what the API does not serve, and reads the identified count from the process', () => {
      const { notes, ...figures } = report(1, { voteCount: 10 })
      expect(figures).toEqual({ identified: undefined, amongIdentified: undefined, overCensus: '90 (90.00%)' })
      expect(notes).not.toContain('Identified members')
      expect(report(1, { voteCount: 10 }, { results: { voteCount: 10, identifiedUsers: 12 } }).identified).toBe('12')
    })
  })

  it('does not claim voter anonymity in the introduction', () => {
    const data = buildCertificateData({
      election: createElection(),
      results: createResults(),
      t: translate,
      now: new Date('2026-01-03T10:00:00Z'),
    })

    expect(data.introParagraphs.join(' ')).toContain('preserving ballot confidentiality')
    expect(data.introParagraphs.join(' ')).not.toMatch(/anonym/i)
  })

  it('degrades to not-available values when the results are missing', () => {
    const data = buildCertificateData({
      election: createElection(),
      results: null,
      t: plainT,
      now: new Date('2026-01-03T10:00:00Z'),
    })

    expect(data.censusParticipation.find((field) => field.label === 'Submitted ballots')?.value).toBe('Not available')
    expect(data.censusParticipation.find((field) => field.label === 'Voter participation')?.value).toBe('Not available')
    expect(data.votingProcessQuestions[0]).toMatchObject({
      totalVotes: 'Not available',
      submittedBallots: 'Not available',
      choices: [
        { name: 'Approve', votes: 'Not available', percentage: 'Not available', numericVotes: null },
        { name: 'Reject', votes: 'Not available', percentage: 'Not available', numericVotes: null },
      ],
    })
  })

  it('reports not-available tallies for a question whose ballot type cannot be inferred', () => {
    // Prod projection of a legacy election: no type and no ballot protocol, so it can't be decoded.
    const election = createElection({ questions: [createQuestion({ type: '', ballotProtocol: undefined })] })

    const data = buildCertificateData({
      election,
      results: createResults(),
      t: plainT,
      now: new Date('2026-01-03T10:00:00Z'),
    })

    expect(data.votingProcessQuestions[0]).toMatchObject({
      totalVotes: 'Not available',
      votingMethod: 'Not available',
      submittedBallots: '10',
      choices: [
        { name: 'Approve', votes: 'Not available', percentage: 'Not available', numericVotes: null },
        { name: 'Reject', votes: 'Not available', percentage: 'Not available', numericVotes: null },
      ],
    })
  })

  it('marks results visibility as hidden when any question is secret until the end', () => {
    const election = createElection({ questions: [createQuestion({ secretUntilTheEnd: true })] })

    const data = buildCertificateData({
      election,
      results: createResults(),
      t: plainT,
      now: new Date('2026-01-03T10:00:00Z'),
    })

    expect(data.generalInformation.find((field) => field.label === 'Results visibility')?.value).toBe(
      'Hidden until the end'
    )
  })

  it('hides question results while secret-until-end processes are not in final results', () => {
    const election = createElection({
      questions: [createQuestion({ secretUntilTheEnd: true, status: 'ENDED' })],
    })

    const data = buildCertificateData({
      election,
      results: createResults({ questions: [createQuestionResults({ finalResults: false })] }),
      t: translate,
      now: new Date('2026-01-03T10:00:00Z'),
    })

    expect(data.resultsHiddenText).toBe('Results are hidden until the process reaches the final results stage.')
    expect(data.votingProcessQuestions).toEqual([])
  })

  it('shows the results of a secret process as soon as its tallies are final, before its status says so', () => {
    const questions = [createQuestion({ secretUntilTheEnd: true, status: 'ENDED', results: FINAL })]
    const data = buildCertificateData({
      election: createElection({ questions }),
      results: createResults(),
      t: translate,
      now: new Date('2026-01-03T10:00:00Z'),
    })

    expect(data.resultsHiddenText).toBeUndefined()
    expect(data.votingProcessQuestions[0].choices.map(({ votes }) => votes)).toEqual(['7', '3'])
  })

  it('says the votes of a canceled question were discarded', () => {
    const data = buildCertificateData({
      election: createElection({ questions: [createQuestion(), canceled('question-2')] }),
      results: createResults(),
      t: translate,
      now: new Date('2026-01-03T10:00:00Z'),
    })

    expect(data.votingProcessQuestions.map(({ canceledText }) => canceledText)).toEqual([
      undefined,
      'The votes cast were discarded. There are no results.',
    ])
  })

  it('always reports the memberbase credentials census with its auth and 2FA setup', () => {
    const election = createElection({
      census: { size: 100, authFields: ['name', 'memberNumber', 'nationalId'], twoFaFields: ['email'] },
    })
    const translations: Record<string, string> = {
      'members.fields.firstname': 'Nom',
      'members.fields.member_number': 'Número de soci',
      'members.fields.national_id': "Document d'Identitat",
    }

    const data = buildCertificateData({
      election,
      results: createResults(),
      t: ((key: string, options?: { defaultValue?: string }) =>
        translations[key] ?? options?.defaultValue ?? key) as never,
      now: new Date('2026-01-03T10:00:00Z'),
    })

    expect(data.authentication.find((field) => field.label === 'Authentication method')?.value).toBe(
      'Memberbase credentials census'
    )
    expect(data.censusParticipation.find((field) => field.label === 'Census source')?.value).toBe(
      'Memberbase credentials census'
    )
    expect(data.authentication.find((field) => field.label === 'Required voter credentials')?.value).toBe(
      "Nom, Número de soci, Document d'Identitat"
    )
    expect(data.authentication.find((field) => field.label === 'Additional identity check')?.value).toBe(
      'Enabled: voters confirm their identity with a one-time code sent to their personal devices.'
    )
  })

  it('claims voter anonymity in the disclaimer of an anonymous process', () => {
    const data = buildCertificateData({
      election: createElection({ census: { size: 100, authFields: ['memberNumber'], anonymous: true } }),
      results: createResults(),
      t: plainT,
      now: new Date('2026-01-03T10:00:00Z'),
    })

    expect(data.disclaimerBullets).toContain('Ballot secrecy and voter anonymity are preserved by design.')
  })

  it('does not claim anonymity for a private process', () => {
    const data = buildCertificateData({
      election: createElection(),
      results: createResults(),
      t: plainT,
      now: new Date('2026-01-03T10:00:00Z'),
    })

    expect(data.disclaimerBullets).not.toContain('Ballot secrecy and voter anonymity are preserved by design.')
    expect(data.disclaimerBullets).toContain(
      'Ballot secrecy is preserved by design; votes remain linkable to a voter identifier.'
    )
  })

  it('reports 2FA as disabled when the census configures none', () => {
    const data = buildCertificateData({
      election: createElection(),
      results: createResults(),
      t: plainT,
      now: new Date('2026-01-03T10:00:00Z'),
    })

    expect(data.authentication.find((field) => field.label === 'Additional identity check')?.value).toBe(
      'Disabled: no additional identity check has been configured in this voting process'
    )
  })

  it('includes the unified abstain bucket for multichoice questions', () => {
    const multichoiceQuestion = createQuestion({
      title: { default: 'Pick priorities' },
      type: 'multichoice',
      ballotProtocol: {
        costExponent: 1,
        costFromWeight: false,
        maxCount: 2,
        maxTotalCost: 0,
        maxValue: 2,
        maxVoteOverwrites: 0,
        uniqueValues: true,
      },
      choices: [
        { title: { default: 'Climate' }, value: 0 },
        { title: { default: 'Housing' }, value: 1 },
      ],
    })
    // Two pick-slots; columns beyond the real choices (value >= 2) are abstain sentinels:
    // Climate = 4, Housing = 3, abstain = 1 + 2 = 3
    const results = createResults({
      questions: [
        createQuestionResults({
          voteCount: 10,
          results: [
            ['4', '0', '1'],
            ['0', '3', '2'],
          ],
        }),
      ],
    })

    const data = buildCertificateData({
      election: createElection({ questions: [multichoiceQuestion] }),
      results,
      t: translate,
      now: new Date('2026-01-03T10:00:00Z'),
    })

    expect(data.votingProcessQuestions[0].votingMethod).toBe('Multiple choice')
    expect(data.votingProcessQuestions[0].choices).toEqual([
      { name: 'Climate', votes: '4', percentage: '40.0%', numericVotes: 4 },
      { name: 'Housing', votes: '3', percentage: '30.0%', numericVotes: 3 },
      { name: 'Picks left unused', votes: '3', percentage: '30.0%', numericVotes: 3 },
    ])
  })

  it('drops the abstain bucket when the protocol reserves no sentinel headroom', () => {
    // maxValue 1 over 2 choices leaves no value above the last choice, so there is no
    // column an abstention could ever land in — the decoder still appends the bucket,
    // but reporting a structural zero as if voters had abstained would be a lie.
    const noAbstainQuestion = createQuestion({
      title: { default: 'Pick priorities' },
      type: 'multichoice',
      ballotProtocol: {
        costExponent: 1,
        costFromWeight: false,
        maxCount: 2,
        maxTotalCost: 0,
        maxValue: 1,
        maxVoteOverwrites: 0,
        uniqueValues: true,
      },
      choices: [
        { title: { default: 'Climate' }, value: 0 },
        { title: { default: 'Housing' }, value: 1 },
      ],
    })
    const results = createResults({
      questions: [
        createQuestionResults({
          voteCount: 10,
          results: [
            ['6', '4'],
            ['4', '6'],
          ],
        }),
      ],
    })

    const data = buildCertificateData({
      election: createElection({ questions: [noAbstainQuestion] }),
      results,
      t: translate,
      now: new Date('2026-01-03T10:00:00Z'),
    })

    expect(data.votingProcessQuestions[0].choices).toEqual([
      { name: 'Climate', votes: '10', percentage: '50.0%', numericVotes: 10 },
      { name: 'Housing', votes: '10', percentage: '50.0%', numericVotes: 10 },
    ])
  })

  it('separates voter participation from weighted voting-power totals', () => {
    const election = createElection({
      census: { size: 3, weighted: true, totalWeight: 20, authFields: ['memberNumber'] },
    })
    const results = createResults({
      questions: [createQuestionResults({ voteCount: 2, results: [['7', '3']] })],
    })

    const data = buildCertificateData({
      election,
      results,
      t: translate,
      now: new Date('2026-01-03T10:00:00Z'),
    })

    expect(data.censusParticipation.find((field) => field.label === 'Eligible voters')?.value).toBe('3')
    expect(data.censusParticipation.find((field) => field.label === 'Submitted ballots')?.value).toBe('2')
    expect(data.censusParticipation.find((field) => field.label === 'Voter participation')?.value).toBe('66.67%')
    expect(data.censusParticipation.find((field) => field.label === 'Counting basis')?.value).toBe('Weighted voting')
    expect(data.censusParticipation.find((field) => field.label === 'Total eligible voting power')?.value).toBe('20')
    expect(data.censusParticipation.find((field) => field.label === 'Voting power used')?.value).toBe('10')
    expect(data.censusParticipation.find((field) => field.label === 'Weighted participation')?.value).toBe('50.00%')
    expect(data.resultValueLabel).toBe('Voting power')
    expect(data.questionTotalLabel).toBe('Voting power used')
    expect(data.votingProcessQuestions[0]).toMatchObject({
      totalVotes: '10',
      countingBasisLabel: 'Weighted voting',
      submittedBallots: '2',
      votingPowerUsed: '10',
      eligibleVotingPower: '20',
      isWeighted: true,
      votingMethod: 'Single choice with weighted voting',
      choices: [
        {
          name: 'Approve',
          votes: '7',
          votingPower: '7',
          percentage: '70.0%',
          castPowerPercentage: '70.0%',
          eligiblePowerPercentage: '35.0%',
          numericVotes: 7,
        },
        {
          name: 'Reject',
          votes: '3',
          votingPower: '3',
          percentage: '30.0%',
          castPowerPercentage: '30.0%',
          eligiblePowerPercentage: '15.0%',
          numericVotes: 3,
        },
      ],
    })
    expect(data.votingProcessQuestions[0].choices[0].ballotCount).toBeUndefined()
  })

  it('reports the cast power of a padded pick-slot multichoice, not its column total', () => {
    // Each ballot fills both pick slots, so the histogram columns total 20 for 10 of power cast.
    const election = createElection({
      census: { size: 2, weighted: true, totalWeight: 20, authFields: ['memberNumber'] },
      questions: [
        createQuestion({
          title: { default: 'Pick priorities' },
          type: 'multichoice',
          ballotProtocol: {
            costExponent: 1,
            costFromWeight: false,
            maxCount: 2,
            maxTotalCost: 0,
            maxValue: 2,
            maxVoteOverwrites: 0,
            uniqueValues: true,
          },
          choices: [
            { title: { default: 'Climate' }, value: 0 },
            { title: { default: 'Housing' }, value: 1 },
          ],
        }),
      ],
    })
    const results = createResults({
      questions: [
        createQuestionResults({
          voteCount: 2,
          results: [
            ['7', '3', '0'],
            ['0', '0', '10'],
          ],
        }),
      ],
    })

    const data = buildCertificateData({
      election,
      results,
      t: translate,
      now: new Date('2026-01-03T10:00:00Z'),
    })

    expect(data.censusParticipation.find((field) => field.label === 'Voting power used')?.value).toBe('10')
    expect(data.censusParticipation.find((field) => field.label === 'Weighted participation')?.value).toBe('50.00%')
    expect(data.votingProcessQuestions[0]).toMatchObject({
      totalVotes: '10',
      votingPowerUsed: '10',
      eligibleVotingPower: '20',
      votingMethod: 'Multiple choice with weighted voting',
    })
  })

  it('reports not-available voting power for a budget question, whose cells hold value times weight', () => {
    // A budget cell sums value x weight, so the cast power is not recoverable from the histogram.
    const election = createElection({
      census: { size: 2, weighted: true, totalWeight: 20, authFields: ['memberNumber'] },
      questions: [
        createQuestion({
          title: { default: 'Budget split' },
          type: 'budget',
          ballotProtocol: {
            costExponent: 1,
            costFromWeight: true,
            maxCount: 2,
            maxTotalCost: 20,
            maxValue: 0,
            maxVoteOverwrites: 0,
            uniqueValues: false,
          },
        }),
      ],
    })
    const results = createResults({
      questions: [
        createQuestionResults({
          voteCount: 2,
          results: [
            ['0', '14'],
            ['0', '6'],
          ],
        }),
      ],
    })

    const data = buildCertificateData({ election, results, t: translate, now: new Date('2026-01-03T10:00:00Z') })

    expect(data.censusParticipation.find((field) => field.label === 'Voting power used')?.value).toBe('Not available')
    expect(data.votingProcessQuestions[0]).toMatchObject({
      totalVotes: 'Not available',
      votingPowerUsed: 'Not available',
    })
  })

  it('reports the ballot count as total votes for budget and quadratic questions of an unweighted census', () => {
    // castVotingPower has no answer for these ballot types; with no weights each ballot counts once.
    const election = createElection({
      census: { size: 2, weighted: false, authFields: ['memberNumber'] },
      questions: [
        createQuestion({
          title: { default: 'Budget split' },
          type: 'budget',
          ballotProtocol: {
            costExponent: 1,
            costFromWeight: true,
            maxCount: 2,
            maxTotalCost: 20,
            maxValue: 0,
            maxVoteOverwrites: 0,
            uniqueValues: false,
          },
        }),
        createQuestion({
          id: 'question-2',
          title: { default: 'Quadratic split' },
          type: 'quadratic',
          ballotProtocol: {
            costExponent: 2,
            costFromWeight: false,
            maxCount: 2,
            maxTotalCost: 0,
            maxValue: 0,
            maxVoteOverwrites: 0,
            uniqueValues: false,
          },
        }),
      ],
    })
    const results = createResults({
      questions: [
        createQuestionResults({
          voteCount: 2,
          results: [
            ['0', '4'],
            ['0', '2'],
          ],
        }),
        createQuestionResults({
          questionId: 'question-2',
          voteCount: 2,
          results: [
            ['1', '0'],
            ['0', '1'],
          ],
        }),
      ],
    })

    const data = buildCertificateData({ election, results, t: translate, now: new Date('2026-01-03T10:00:00Z') })

    expect(data.votingProcessQuestions.map((question) => question.totalVotes)).toEqual(['2', '2'])
    expect(data.votingProcessQuestions.map((question) => question.votingPowerUsed)).toEqual(['2', '2'])
  })

  it('reports the cast power of an approval question, not the sum of its dense histogram', () => {
    // Dense approval: each option row holds the weight that left it unselected and selected.
    // Both rows total the 10 of power cast; the column total would double it.
    const election = createElection({
      census: { size: 2, weighted: true, totalWeight: 20, authFields: ['memberNumber'] },
      questions: [
        createQuestion({
          title: { default: 'Approve any' },
          type: 'approval',
          ballotProtocol: {
            costExponent: 1,
            costFromWeight: false,
            maxCount: 2,
            maxTotalCost: 0,
            maxValue: 1,
            maxVoteOverwrites: 0,
            uniqueValues: false,
          },
        }),
      ],
    })
    const results = createResults({
      questions: [
        createQuestionResults({
          voteCount: 2,
          results: [
            ['3', '7'],
            ['8', '2'],
          ],
        }),
      ],
    })

    const data = buildCertificateData({ election, results, t: translate, now: new Date('2026-01-03T10:00:00Z') })

    expect(data.votingProcessQuestions[0]).toMatchObject({ totalVotes: '10', votingPowerUsed: '10' })
  })

  it('degrades weighted power values to not-available when totalWeight is absent (list reads)', () => {
    const election = createElection({
      census: { size: 3, weighted: true, authFields: ['memberNumber'] },
    })
    const results = createResults({
      questions: [createQuestionResults({ voteCount: 2, results: [['7', '3']] })],
    })

    const data = buildCertificateData({
      election,
      results,
      t: translate,
      now: new Date('2026-01-03T10:00:00Z'),
    })

    expect(data.censusParticipation.find((field) => field.label === 'Total eligible voting power')?.value).toBe(
      'Not available'
    )
    expect(data.censusParticipation.find((field) => field.label === 'Weighted participation')?.value).toBe(
      'Not available'
    )
    expect(data.votingProcessQuestions[0].eligibleVotingPower).toBe('Not available')
    expect(data.votingProcessQuestions[0].choices[0].eligiblePowerPercentage).toBeUndefined()
  })

  it('summarizes multi-question voting power as a range in section 4', () => {
    const election = createElection({
      census: { size: 5, weighted: true, totalWeight: 20 },
      questions: [
        createQuestion({ title: { default: 'First weighted proposal' } }),
        createQuestion({ id: 'question-2', title: { default: 'Second weighted proposal' } }),
      ],
    })
    const results = createResults({
      questions: [
        createQuestionResults({ voteCount: 3, results: [['7', '3']] }),
        createQuestionResults({ questionId: 'question-2', voteCount: 3, results: [['2', '3']] }),
      ],
    })

    const data = buildCertificateData({
      election,
      results,
      t: translate,
      now: new Date('2026-01-03T10:00:00Z'),
    })

    expect(data.censusParticipation.find((field) => field.label === 'Voting power used')?.value).toBe('5 - 10')
    expect(data.censusParticipation.find((field) => field.label === 'Weighted participation')?.value).toBe(
      '25.00% - 50.00%'
    )
    expect(data.votingProcessQuestions[1]).toMatchObject({
      totalVotes: '5',
      votingPowerUsed: '5',
      eligibleVotingPower: '20',
      choices: [
        { name: 'Approve', votingPower: '2', castPowerPercentage: '40.0%', eligiblePowerPercentage: '10.0%' },
        { name: 'Reject', votingPower: '3', castPowerPercentage: '60.0%', eligiblePowerPercentage: '15.0%' },
      ],
    })
  })
})

describe('resolveReportElection', () => {
  it('re-fetches the detail read for a weighted census missing totalWeight', async () => {
    const listElection = createElection({ census: { size: 3, weighted: true } })
    const detailElection = createElection({ census: { size: 3, weighted: true, totalWeight: 20 } })
    const get = vi.fn().mockResolvedValue(detailElection)

    await expect(resolveReportElection({ elections: { get } }, listElection)).resolves.toBe(detailElection)
    expect(get).toHaveBeenCalledWith(listElection.id)
  })

  it('re-reads the process even when nothing is missing, so the report never certifies a cached copy', async () => {
    const cached = createElection()
    const fresh = createElection({ questions: [createQuestion({ status: 'RESULTS' })] })
    const get = vi.fn().mockResolvedValue(fresh)

    await expect(resolveReportElection({ elections: { get } }, cached)).resolves.toBe(fresh)
    expect(get).toHaveBeenCalledWith(cached.id)
  })

  it('falls back to the given election when the fetch fails', async () => {
    const listElection = createElection({ census: { size: 3, weighted: true } })
    const get = vi.fn().mockRejectedValue(new Error('offline'))

    await expect(resolveReportElection({ elections: { get } }, listElection)).resolves.toBe(listElection)
  })

  it('falls back to the given election when the fresh read is no longer downloadable', async () => {
    const cached = createElection()
    const get = vi.fn().mockResolvedValue({ ...createElection(), published: false })

    await expect(resolveReportElection({ elections: { get } }, cached)).resolves.toBe(cached)
  })
})

describe('resolveReportResults', () => {
  const finalResults = createResults()
  const liveResults = createResults({ questions: [createQuestionResults({ finalResults: false })] })
  const clientWith = (getResults: () => Promise<VotingProcessResultsResponse>) => ({ elections: { getResults } })

  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it('takes the tallies read now', async () => {
    const getResults = vi.fn().mockResolvedValue(finalResults)

    await expect(resolveReportResults(clientWith(getResults), createElection(), liveResults)).resolves.toBe(
      finalResults
    )
    expect(getResults).toHaveBeenCalledTimes(1)
  })

  it('takes the ones of the process read, with its counters, when the results cannot be read', async () => {
    const getResults = vi.fn().mockRejectedValue(new Error('offline'))
    const election = createElection({
      questions: [createQuestion({ status: 'ENDED', results: FINAL })],
      results: { voteCount: 12 },
    })

    await expect(resolveReportResults(clientWith(getResults), election, null)).resolves.toMatchObject({
      id: PROCESS_ID,
      voteCount: 12,
      questions: [{ questionId: 'question-1', results: [['7', '3']], finalResults: true }],
    })
  })

  it('reads again while the server still answers with a tally from before the end', async () => {
    const getResults = vi.fn().mockResolvedValue(finalResults)
    getResults.mockResolvedValueOnce(liveResults).mockResolvedValueOnce(liveResults)
    const resolved = resolveReportResults(clientWith(getResults), createElection(), liveResults)
    await vi.runAllTimersAsync()

    await expect(resolved).resolves.toBe(finalResults)
    expect(getResults).toHaveBeenCalledTimes(3)
  })

  it('refuses a report with any tally missing', async () => {
    const election = createElection({ questions: [createQuestion(), createQuestion({ id: 'question-2' })] })
    const resolved = resolveReportResults(clientWith(vi.fn().mockResolvedValue(finalResults)), election, finalResults)
    const refused = expect(resolved).rejects.toThrow()
    await vi.runAllTimersAsync()

    await refused
  })

  it('asks for no tally of a canceled question', async () => {
    const election = createElection({ questions: [createQuestion(), canceled('question-2')] })

    await expect(
      resolveReportResults(clientWith(vi.fn().mockResolvedValue(finalResults)), election, null)
    ).resolves.toBe(finalResults)
  })
})
