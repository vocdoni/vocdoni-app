import { useTranslation } from 'react-i18next'
import { useVoteText } from '~i18n/use-vote-text'
import { quantity } from '~utils/numbers'
import { type Participation, type QuestionParticipation, sharesOf } from '~utils/participation'
import type { SummaryModel } from './use-summary-model'

/** What a question's bar says: votes over the participants, and its abstention once anyone has voted or it closed. */
export type QuestionLine = {
  sentence: string
  percent?: number
  abstention?: string
  /** Every participant voted. */
  full: boolean
}

/** The sentences on who took part and who abstained. `past` words a closed vote or question. */
export const useParticipationText = () => {
  const { t } = useTranslation()
  const { text } = useVoteText()

  // `count` stays out of the shared values: the extractor only finds the plurals of a count written in the call.
  /** "201 of 312 members have taken part, 64%." */
  const headline = ({ tookPart, census }: Participation, past: boolean): string => {
    if (!tookPart)
      return past
        ? t('votes.participation.headline.none_past', { defaultValue: 'Nobody took part.' })
        : t('votes.participation.headline.none_now', { defaultValue: 'Nobody has taken part yet.' })
    if (tookPart === census)
      return past
        ? t('votes.participation.headline.all_past', {
            defaultValue_one: 'The only member of the census took part.',
            defaultValue_other: 'All {{count, number}} members of the census took part.',
            count: census,
          })
        : t('votes.participation.headline.all_now', {
            defaultValue_one: 'The only member of the census has taken part.',
            defaultValue_other: 'All {{count, number}} members of the census have taken part.',
            count: census,
          })
    const values = { total: quantity(census), percent: sharesOf(tookPart, census).percent }
    return past
      ? t('votes.participation.headline.of_past', {
          defaultValue_one: '{{count, number}} of {{total}} members took part, {{percent}}%.',
          defaultValue_other: '{{count, number}} of {{total}} members took part, {{percent}}%.',
          count: tookPart,
          ...values,
        })
      : t('votes.participation.headline.of_now', {
          defaultValue_one: '{{count, number}} of {{total}} members has taken part, {{percent}}%.',
          defaultValue_other: '{{count, number}} of {{total}} members have taken part, {{percent}}%.',
          count: tookPart,
          ...values,
        })
  }

  /** "184 of the 201 participants have voted" and "Abstention now: 17, 8%". */
  const question = ({ voted, participants }: QuestionParticipation, past: boolean): QuestionLine => {
    const { percent, rest } = sharesOf(voted, participants)
    if (!participants)
      return {
        sentence: past
          ? t('votes.participation.question.empty_past', { defaultValue: 'There were no participants' })
          : t('votes.participation.question.empty_now', { defaultValue: 'There are no participants yet' }),
        full: false,
      }
    const values = { abstention: quantity(participants - voted), percent: rest }
    const abstention = past
      ? t('votes.participation.question.abstention_past', {
          defaultValue: 'Abstention: {{abstention}}, {{percent}}%',
          ...values,
        })
      : t('votes.participation.question.abstention_now', {
          defaultValue: 'Abstention now: {{abstention}}, {{percent}}%',
          ...values,
        })
    if (!voted)
      return past
        ? {
            sentence: t('votes.participation.question.none_past', {
              defaultValue_one: 'The only participant did not vote',
              defaultValue_other: 'None of the {{count, number}} participants voted',
              count: participants,
            }),
            abstention,
            full: false,
          }
        : {
            sentence: t('votes.participation.question.none_now', {
              defaultValue_one: 'The only participant has not voted yet',
              defaultValue_other: 'None of the {{count, number}} participants has voted yet',
              count: participants,
            }),
            full: false,
          }
    if (voted === participants)
      return {
        sentence: past
          ? t('votes.participation.question.all_past', {
              defaultValue_one: 'The only participant voted',
              defaultValue_other: 'All {{count, number}} participants voted',
              count: participants,
            })
          : t('votes.participation.question.all_now', {
              defaultValue_one: 'The only participant has voted',
              defaultValue_other: 'All {{count, number}} participants have voted',
              count: participants,
            }),
        percent,
        abstention: t('votes.participation.question.no_abstention', { defaultValue: 'No abstention' }),
        full: true,
      }
    return {
      sentence: past
        ? t('votes.participation.question.some_past', {
            defaultValue_one: '{{count, number}} of the {{participants}} participants voted',
            defaultValue_other: '{{count, number}} of the {{participants}} participants voted',
            count: voted,
            participants: quantity(participants),
          })
        : t('votes.participation.question.some_now', {
            defaultValue_one: '{{count, number}} of the {{participants}} participants has voted',
            defaultValue_other: '{{count, number}} of the {{participants}} participants have voted',
            count: voted,
            participants: quantity(participants),
          }),
      percent,
      abstention,
      full: false,
    }
  }

  /** A closed question on its folded line: "214 of 238 voted". */
  const folded = ({ voted, participants }: QuestionParticipation): string => {
    if (!participants) return question({ voted, participants }, true).sentence
    return voted
      ? t('votes.participation.question.folded', {
          defaultValue_one: '{{count, number}} of {{participants}} voted',
          defaultValue_other: '{{count, number}} of {{participants}} voted',
          count: voted,
          participants: quantity(participants),
        })
      : t('votes.participation.question.folded_none', { defaultValue: 'Nobody voted' })
  }

  // What the minutes say of one question. Question by question, members keep coming in after it closes, so the line
  // says which participants it counts.
  const minutesLine = ({ voted, participants }: QuestionParticipation, atClose: boolean): string => {
    if (!participants)
      return t('votes.participation.minutes.no_participants', { defaultValue: 'There were no participants.' })
    if (!voted)
      return atClose
        ? t('votes.participation.minutes.none_at_close', {
            defaultValue_one: 'The only participant it had when it closed did not vote.',
            defaultValue_other: 'None of the {{count, number}} participants it had when it closed voted.',
            count: participants,
          })
        : t('votes.participation.minutes.none', {
            defaultValue_one: 'The only participant did not vote.',
            defaultValue_other: 'None of the {{count, number}} participants voted.',
            count: participants,
          })
    if (voted === participants)
      return atClose
        ? t('votes.participation.minutes.all_at_close', {
            defaultValue_one: 'The only participant it had when it closed voted. No abstention.',
            defaultValue_other: 'All {{count, number}} participants it had when it closed voted. No abstention.',
            count: participants,
          })
        : t('votes.participation.minutes.all', {
            defaultValue_one: 'The only participant voted. No abstention.',
            defaultValue_other: 'All {{count, number}} participants voted. No abstention.',
            count: participants,
          })
    const values = {
      participants: quantity(participants),
      abstention: quantity(participants - voted),
      ...sharesOf(voted, participants),
    }
    return atClose
      ? t('votes.participation.minutes.some_at_close', {
          defaultValue_one:
            '{{count, number}} of the {{participants}} participants it had when it closed voted, {{percent}}%. Abstention:\u00a0{{abstention}},\u00a0{{rest}}%.',
          defaultValue_other:
            '{{count, number}} of the {{participants}} participants it had when it closed voted, {{percent}}%. Abstention:\u00a0{{abstention}},\u00a0{{rest}}%.',
          count: voted,
          ...values,
        })
      : t('votes.participation.minutes.some', {
          defaultValue_one:
            '{{count, number}} of the {{participants}} participants voted, {{percent}}%. Abstention:\u00a0{{abstention}},\u00a0{{rest}}%.',
          defaultValue_other:
            '{{count, number}} of the {{participants}} participants voted, {{percent}}%. Abstention:\u00a0{{abstention}},\u00a0{{rest}}%.',
          count: voted,
          ...values,
        })
  }

  /** The text for the minutes of a closed vote: who took part, then a line per question, in ballot order. */
  const minutes = (
    { tookPart, census }: Participation,
    { election, questionParticipation, questionStates, byQuestion }: SummaryModel
  ): { lead: string; items: string[] } => {
    const { percent, rest } = sharesOf(tookPart, census)
    const turnout =
      tookPart === census
        ? t('votes.participation.minutes.everyone', {
            defaultValue_one: 'They took part.',
            defaultValue_other: 'All of them took part.',
            count: census,
          })
        : t('votes.participation.minutes.turnout', {
            defaultValue: '{{tookPart}}, and {{absent}}.',
            tookPart: t('votes.participation.minutes.took_part', {
              defaultValue_one: '{{count, number}} member took part, {{percent}}% of the census',
              defaultValue_other: '{{count, number}} members took part, {{percent}}% of the census',
              count: tookPart,
              percent,
            }),
            absent: t('votes.participation.minutes.absent', {
              defaultValue_one: '{{count, number}} did not, {{percent}}%',
              defaultValue_other: '{{count, number}} did not, {{percent}}%',
              count: census - tookPart,
              percent: rest,
            }),
          })
    const line = (index: number): string => {
      if (questionStates[index] === 'notOpened')
        return t('votes.participation.minutes.not_opened', { defaultValue: 'It was not opened.' })
      if (questionStates[index] === 'canceled')
        return t('votes.participation.minutes.canceled', { defaultValue: 'It was canceled.' })
      const counts = questionParticipation[index]
      return counts ? minutesLine(counts, byQuestion) : ''
    }
    return {
      lead: [
        t('votes.participation.minutes.census', {
          defaultValue_one: 'Census: {{count, number}} member.',
          defaultValue_other: 'Census: {{count, number}} members.',
          count: census,
        }),
        turnout,
        t('votes.participation.minutes.definition', {
          defaultValue:
            'Whoever identified on the voting page counts as having taken part, even if they did not vote afterwards.',
        }),
      ].join(' '),
      items: election.questions.map((entry, index) =>
        t('votes.participation.minutes.item', {
          defaultValue: '“{{title}}” {{line}}',
          title: text(entry.title),
          line: line(index),
        })
      ),
    }
  }

  return { headline, question, folded, minutes }
}
