import { BallotType } from '@vocdoni/ballot'
import type { TFunction } from 'i18next'
import { censusFieldLabel } from '~components/Process/Create/VoterAuthentication/fields'
import { resultTypeLabel } from '~components/Process/resultTypeLabels'
import type { ReportFormat } from './report-format'
import type { ReportMethod, ReportQuestion, ReportRow, Share, VotingReport } from './report'

/** What the report says: the sentences, labels and rows of `pdf-document.tsx`, without their layout. */
export type ReportText = ReturnType<typeof createReportText>

export type TurnoutRow = {
  label: string
  /** "at least" or "at most", when the figure is a bound. */
  qualifier?: string
  count: string
  share?: string
  /** What the share is taken of: "of the census". */
  base?: string
  strong?: boolean
  /** The figures are ranges, which take more room than a count. */
  wide?: boolean
}

export const hasBaseShare = (question: ReportQuestion) => question.rows.some(({ baseShare }) => baseShare !== undefined)

const methodRule = ({ type, options, min = 0, max = 0, amount }: ReportMethod, t: TFunction, format: ReportFormat) => {
  const total = format.int(options)
  switch (type) {
    case BallotType.SingleChoice:
      return t('process_pdf.rule.single', { defaultValue: 'Each member picks one option.' })
    case BallotType.MultiChoice:
      if (min === max) {
        return t('process_pdf.rule.multiple_exact', {
          defaultValue_one: 'Each member marks {{count, number}} option.',
          defaultValue_other: 'Each member marks {{count, number}} options.',
          count: max,
        })
      }
      return min > 1
        ? t('process_pdf.rule.multiple_between', {
            defaultValue: 'Each member marks between {{min}} and {{max}} options.',
            min,
            max,
          })
        : t('process_pdf.rule.multiple_up_to', {
            defaultValue_one: 'Each member can mark up to {{count, number}} option.',
            defaultValue_other: 'Each member can mark up to {{count, number}} options.',
            count: max,
          })
    case BallotType.Approval:
      return max >= options
        ? t('process_pdf.rule.approval_any', { defaultValue: 'Each member can approve any number of options.' })
        : t('process_pdf.rule.approval_up_to', {
            defaultValue_one: 'Each member can approve up to {{count, number}} option.',
            defaultValue_other: 'Each member can approve up to {{count, number}} options.',
            count: max,
          })
    case BallotType.Ranked:
      return t('process_pdf.rule.ranked', {
        defaultValue_one:
          'Each member puts the {{options}} options in order, from the most wanted to the least. On each ballot the first option gets {{count, number}} point and each following position one point less.',
        defaultValue_other:
          'Each member puts the {{options}} options in order, from the most wanted to the least. On each ballot the first option gets {{count, number}} points and each following position one point less.',
        options: total,
        count: amount ?? 0,
      })
    case BallotType.Budget:
      return amount
        ? t('process_pdf.rule.budget', {
            defaultValue_one:
              'Each member shares out {{count, number}} point among the {{options}} options, as they like.',
            defaultValue_other:
              'Each member shares out {{count, number}} points among the {{options}} options, as they like.',
            options: total,
            count: amount,
          })
        : t('process_pdf.rule.budget_open', {
            defaultValue: 'Each member shares out points among the {{options}} options, as they like.',
            options: total,
          })
    case BallotType.Quadratic:
      return amount
        ? t('process_pdf.rule.quadratic', {
            defaultValue_one:
              'Each member spends {{count, number}} credit across the {{options}} options. Each extra vote for the same option costs more credits.',
            defaultValue_other:
              'Each member spends {{count, number}} credits across the {{options}} options. Each extra vote for the same option costs more credits.',
            options: total,
            count: amount,
          })
        : t('process_pdf.rule.quadratic_open', {
            defaultValue:
              'Each member spends credits across the {{options}} options. Each extra vote for the same option costs more credits.',
            options: total,
          })
  }
}

const codeLabel = (channel: string, t: TFunction) => {
  switch (channel) {
    case 'email':
      return t('process_pdf.technical.code_email', { defaultValue: 'One-time code sent by email' })
    case 'phone':
      return t('process_pdf.technical.code_sms', { defaultValue: 'One-time code sent by SMS' })
    default:
      return t('process_pdf.technical.code', { defaultValue: 'One-time code' })
  }
}

export const createReportText = (report: VotingReport, t: TFunction, format: ReportFormat) => {
  const { turnout, census } = report
  const { int, percent } = format

  const title = t('process_pdf.title', { defaultValue: 'Results report' })

  // Dates stand alone, never after an article or a preposition: Catalan and Italian elide them before some days.
  const issued = t('process_pdf.issued_by', {
    defaultValue: 'Issued by Vocdoni (Synergize SL) · {{date}}, {{time}} ({{zone}})',
    date: format.date(report.issuedAt),
    time: format.time(report.issuedAt),
    zone: format.zone(report.issuedAt),
  })

  const period = () => {
    const { start, end } = report
    if (!start || !end) return ''
    const zone = format.zone(end)
    if (format.sameDay(start, end)) {
      return t('process_pdf.summary.open_same_day', {
        defaultValue: 'Vote open: {{date}}, {{from}} to {{to}} ({{zone}}).',
        date: format.date(start),
        from: format.time(start),
        to: format.time(end),
        zone,
      })
    }
    // A vote open across a clock change starts and ends on different offsets.
    const startZone = format.zone(start) === zone ? '' : ` (${format.zone(start)})`
    return t('process_pdf.summary.open', {
      defaultValue: 'Vote open: {{start}} – {{end}} ({{zone}}).',
      start: `${format.date(start)}, ${format.time(start)}${startZone}`,
      end: `${format.date(end)}, ${format.time(end)}`,
      zone,
    })
  }

  const summary = [
    period(),
    census.size
      ? t('process_pdf.summary.census', {
          defaultValue_one: 'Census: {{members}} member.',
          defaultValue_other: 'Census: {{members}} members.',
          members: int(census.size),
          count: census.size,
        })
      : '',
    t('process_pdf.summary.questions', {
      defaultValue_one: '{{questions}} question.',
      defaultValue_other: '{{questions}} questions.',
      questions: int(report.questions.length),
      count: report.questions.length,
    }),
  ]
    .filter(Boolean)
    .join(' ')

  const ofCensus = t('process_pdf.turnout.of_census', { defaultValue: 'of the census' })
  const atMost = t('process_pdf.turnout.at_most', { defaultValue: 'at most' })
  const figures = ({ count, share }: Share, base: string) =>
    share === null ? { count: int(count) } : { count: int(count), share: percent(share), base }
  // With several questions the voters are a floor, so whoever is left over is a ceiling.
  const abstention = (label: string, share: Share, base: string): TurnoutRow => ({
    label,
    qualifier: turnout.votedIsFloor && share.count > 0 ? atMost : undefined,
    ...figures(share, base),
  })
  const range = (min: string, max: string) => (min === max ? max : `${min}–${max}`)

  const turnoutRows: TurnoutRow[] = [
    ...(census.size
      ? [{ label: t('process_pdf.turnout.census', { defaultValue: 'Members of the census' }), count: int(census.size) }]
      : []),
    ...(turnout.identified
      ? [
          {
            label: t('process_pdf.turnout.identified', { defaultValue: 'Identified members' }),
            ...figures(turnout.identified, ofCensus),
          },
        ]
      : []),
    {
      label: t('process_pdf.turnout.voted', { defaultValue: 'Voted' }),
      qualifier: turnout.votedIsFloor ? t('process_pdf.turnout.at_least', { defaultValue: 'at least' }) : undefined,
      ...figures(turnout.voted, ofCensus),
      strong: true,
    },
    ...(turnout.abstentionIdentified
      ? [
          abstention(
            t('process_pdf.turnout.abstention_identified', { defaultValue: 'Abstention among those identified' }),
            turnout.abstentionIdentified,
            t('process_pdf.turnout.of_identified', { defaultValue: 'of those identified' })
          ),
        ]
      : []),
    ...(turnout.abstentionCensus
      ? [
          abstention(
            t('process_pdf.turnout.abstention_census', { defaultValue: 'Abstention over the census' }),
            turnout.abstentionCensus,
            ofCensus
          ),
        ]
      : []),
    ...(census.weighted && census.totalWeight !== undefined
      ? [
          {
            label: t('process_pdf.turnout.total_weight', { defaultValue: 'Total weight of the census' }),
            count: int(census.totalWeight),
          },
        ]
      : []),
    ...(turnout.weight
      ? [
          {
            label: t('process_pdf.turnout.weight_cast', { defaultValue: 'Vote weight cast' }),
            count: range(int(turnout.weight.min.count), int(turnout.weight.max.count)),
            share: range(percent(turnout.weight.min.share), percent(turnout.weight.max.share)),
            base: t('process_pdf.turnout.of_weight', { defaultValue: 'of the census weight' }),
            wide: turnout.weight.min.count !== turnout.weight.max.count,
          },
        ]
      : []),
  ]

  const turnoutNote = [
    ...(turnout.identified
      ? [
          t('process_pdf.turnout.identified_note', {
            defaultValue: 'Identified members are those whose credentials were accepted on the voting page.',
          }),
        ]
      : []),
    ...(turnout.abstentionIdentified && turnout.abstentionCensus
      ? [
          t('process_pdf.turnout.abstention_note', {
            defaultValue:
              'Abstention among those identified counts the identified members who did not vote; abstention over the census counts every member who did not vote.',
          }),
        ]
      : []),
    ...(turnout.votedIsFloor
      ? [
          t('process_pdf.turnout.bounds_note', {
            defaultValue:
              'A member may vote on some questions only: so the number of voters is a minimum (that of the most voted question) and the abstention is a maximum.',
          }),
        ]
      : []),
  ].join(' ')

  const columnLabels = {
    votes: {
      value: t('process_pdf.results.votes', { defaultValue: 'Votes' }),
      share: t('process_pdf.results.share_votes', { defaultValue: '% of votes' }),
    },
    points: {
      value: t('process_pdf.results.points', { defaultValue: 'Points' }),
      share: t('process_pdf.results.share_points', { defaultValue: '% of points' }),
    },
    weight: {
      value: t('process_pdf.results.weight', { defaultValue: 'Weighted votes' }),
      share: t('process_pdf.results.share_weight', { defaultValue: '% of weight cast' }),
    },
  }

  const baseShareLabels = {
    votes: t('process_pdf.results.share_voters', { defaultValue: '% of voters' }),
    weight: t('process_pdf.results.share_census_weight', { defaultValue: '% of census weight' }),
    // Points have no second share.
    points: undefined,
  }

  /** Who voted on the question, who did not and, on a weighted census, the weight cast. */
  const questionTurnout = ({ voted, identified, abstention, weight }: ReportQuestion) =>
    [
      identified !== undefined
        ? t('process_pdf.results.voted_of_identified', {
            defaultValue_one: '{{voted}} of the {{identified}} identified members voted.',
            defaultValue_other: '{{voted}} of the {{identified}} identified members voted.',
            voted: int(voted),
            identified: int(identified),
            count: voted,
          })
        : t('process_pdf.results.voted', {
            defaultValue_one: '{{voted}} member voted.',
            defaultValue_other: '{{voted}} members voted.',
            voted: int(voted),
            count: voted,
          }),
      ...(abstention
        ? [
            t('process_pdf.results.abstention', {
              defaultValue: 'Abstention: {{abstentions}} ({{share}}).',
              abstentions: int(abstention.count),
              share: percent(abstention.share),
            }),
          ]
        : []),
      ...(weight && census.totalWeight !== undefined
        ? [
            t('process_pdf.results.weight_cast', {
              defaultValue: 'Vote weight cast: {{cast}} of {{total}} ({{share}} of the census weight).',
              cast: int(weight.count),
              total: int(census.totalWeight),
              share: percent(weight.share),
            }),
          ]
        : []),
    ].join(' ')

  /** What the two shares of a multiple choice are taken of, or why the points do not add up to those of the ballots. */
  const questionNote = (question: ReportQuestion) => {
    if (question.weightedPoints) {
      return t('process_pdf.results.weighted_points', {
        defaultValue: "Each member's points are multiplied by their weight.",
      })
    }
    if (question.unit !== 'votes' || !hasBaseShare(question)) return ''
    const values = { picks: int(question.total), voters: int(question.voted) }
    return question.rows.some(({ kind }) => kind === 'unused')
      ? t('process_pdf.results.shares_note_unused', {
          defaultValue:
            '“% of votes”: of the {{picks}} picks counted, marked or not; it adds up to 100%. “% of voters”: of the {{voters}} members who voted on the question; as each can mark more than one option, it can add up to more than 100%.',
          ...values,
        })
      : t('process_pdf.results.shares_note', {
          defaultValue:
            '“% of votes”: of the {{picks}} votes cast; it adds up to 100%. “% of voters”: of the {{voters}} members who voted on the question; as each can mark more than one option, it can add up to more than 100%.',
          ...values,
        })
  }

  const moment = (date: Date) =>
    `${format.date(date)}, ${format.timeWithSeconds(date)} (${format.zone(date)}) · ${format.utc(date)}`

  const identification = [
    ...census.authFields.map((field) => censusFieldLabel(t, field)),
    ...census.twoFaFields.map((channel) => codeLabel(channel, t)),
  ].join(' · ')

  // A condition the vote's data does not settle gets no row, never a guess.
  const voteChanges = () => {
    if (report.maxVoteOverwrites === undefined) return undefined
    return report.maxVoteOverwrites
      ? t('process_pdf.technical.vote_changes_allowed', {
          defaultValue_one: 'A vote could be changed {{count, number}} time',
          defaultValue_other: 'A vote could be changed up to {{count, number}} times',
          count: report.maxVoteOverwrites,
        })
      : t('process_pdf.technical.vote_changes_none', { defaultValue: 'A vote could not be changed once cast' })
  }
  const resultsDuring = () => {
    if (report.hiddenUntilEnd === undefined) return undefined
    return report.hiddenUntilEnd
      ? t('process_pdf.technical.results_hidden', { defaultValue: 'Hidden until it closed' })
      : t('process_pdf.technical.results_live', { defaultValue: 'Visible live' })
  }

  const technicalRows: { label: string; value?: string }[] = [
    { label: t('process_pdf.technical.vote_id', { defaultValue: 'Vote identifier' }), value: report.id },
    {
      label: t('process_pdf.technical.organization', { defaultValue: 'Organization address' }),
      value: report.organization.address,
    },
    { label: t('process_pdf.technical.network', { defaultValue: 'Network' }), value: report.network },
    {
      label: t('process_pdf.technical.opening', { defaultValue: 'Opening' }),
      value: report.start && moment(report.start),
    },
    { label: t('process_pdf.technical.closing', { defaultValue: 'Closing' }), value: report.end && moment(report.end) },
    {
      label: t('process_pdf.technical.scheduled_closing', { defaultValue: 'Scheduled closing' }),
      value: report.scheduledEnd && moment(report.scheduledEnd),
    },
    {
      label: t('process_pdf.technical.census', { defaultValue: 'Census' }),
      value: census.weighted
        ? t('process_pdf.technical.census_weighted', {
            defaultValue: 'Weighted: each member votes with their own weight',
          })
        : t('process_pdf.technical.census_equal', { defaultValue: 'One vote per member' }),
    },
    {
      label: t('process_pdf.technical.identification', { defaultValue: 'Identification of members' }),
      value: identification || t('process_pdf.technical.no_identification', { defaultValue: 'Not on record' }),
    },
    {
      label: t('process_pdf.technical.vote_changes', { defaultValue: 'Changing a vote' }),
      value: voteChanges(),
    },
    {
      label: t('process_pdf.technical.results_during', { defaultValue: 'Results during the vote' }),
      value: resultsDuring(),
    },
    { label: t('process_pdf.technical.issued', { defaultValue: 'Report issued' }), value: moment(report.issuedAt) },
  ]

  const questionLabel = (number: number) =>
    t('process_pdf.results.question', { defaultValue: 'Question {{number}}', number })

  return {
    title,
    issued,
    issuedOn: t('process_pdf.issued_on', {
      defaultValue: 'Issue date: {{date}}',
      date: format.date(report.issuedAt),
    }),
    voteId: t('process_pdf.vote_id', { defaultValue: 'Vote {{id}}', id: report.id }),
    page: (page: number, total: number) =>
      t('process_pdf.page', { defaultValue: 'Page {{page}} of {{total}}', page, total }),
    summary,
    turnout: {
      title: t('process_pdf.turnout.title', { defaultValue: 'Turnout' }),
      rows: turnoutRows,
      note: turnoutNote,
    },
    results: {
      title: t('process_pdf.results.title', { defaultValue: 'Results' }),
      question: questionLabel,
      /** The method's name and its rule, or nothing for a legacy question whose type cannot be told. */
      method: ({ method }: ReportQuestion) =>
        method ? { name: `${resultTypeLabel(t, method.type)}.`, rule: methodRule(method, t, format) } : undefined,
      turnout: questionTurnout,
      note: questionNote,
      columns: (question: ReportQuestion) => ({
        ...columnLabels[question.unit],
        option: t('process_pdf.results.option', { defaultValue: 'Option' }),
        baseShare: hasBaseShare(question) ? baseShareLabels[question.unit] : undefined,
      }),
      continued: ({ number }: ReportQuestion) =>
        t('process_pdf.results.continued', {
          defaultValue: '{{question}} (continued)',
          question: questionLabel(number),
        }),
      name: ({ kind, name }: ReportRow) => {
        if (kind === 'unused') return t('process_pdf.results.unused_picks', { defaultValue: 'Picks left unused' })
        return name || (kind === 'blank' ? t('voter.question.blank', { defaultValue: 'Blank vote' }) : '')
      },
      total: t('process_pdf.results.total', { defaultValue: 'Total' }),
      canceled: {
        tag: t('process_pdf.results.canceled', { defaultValue: 'Canceled question.' }),
        body: t('votes.summary.idle.canceled_body', {
          defaultValue: 'The votes cast were discarded. There are no results.',
        }),
      },
      empty: t('process_pdf.results.empty', { defaultValue: 'Nobody voted on this question.' }),
      unreadable: t('process_pdf.results.unreadable', { defaultValue: 'The tally of this question cannot be read.' }),
    },
    verification: {
      title: t('process_pdf.verification.title', { defaultValue: 'Verification' }),
      intro: report.questions.some(({ explorerUrl }) => explorerUrl)
        ? t('process_pdf.verification.intro', {
            defaultValue:
              'Each question is a voting process of its own, recorded on the Vocdoni blockchain, with a public page in the Explorer. To check its result, open the link or scan the QR code and compare the number of votes and the tally with those of this report.',
          })
        : t('process_pdf.verification.no_explorer', { defaultValue: 'This network has no public explorer.' }),
    },
    technical: {
      title: t('process_pdf.technical.title', { defaultValue: 'Technical data' }),
      rows: technicalRows.filter((row): row is { label: string; value: string } => !!row.value),
    },
    scope: {
      title: t('process_pdf.scope.title', { defaultValue: 'Scope' }),
      paragraphs: [
        t('process_pdf.scope.issuer', {
          defaultValue:
            'Vocdoni (Synergize SL) issues this report as the technical provider of the vote. It holds the figures of the final tally as they stand on the platform.',
        }),
        t('process_pdf.scope.legal', {
          defaultValue:
            'Vocdoni does not certify the legal validity of the vote, the census the organization supplied, or compliance with its statutes.',
        }),
        t('process_pdf.scope.generated', {
          defaultValue:
            'This PDF is generated when it is downloaded, with the issue date it shows. It carries no electronic signature or seal.',
        }),
      ],
    },
    signature: {
      title: t('process_pdf.signature.title', { defaultValue: 'Signature of the organization' }),
      sign: t('process_pdf.signature.sign', { defaultValue: 'Signature' }),
      fields: [
        t('process_pdf.signature.name', { defaultValue: 'Full name' }),
        t('process_pdf.signature.role', { defaultValue: 'Role' }),
        t('process_pdf.signature.place_date', { defaultValue: 'Place and date' }),
      ],
    },
  }
}
