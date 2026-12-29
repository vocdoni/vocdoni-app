import { Span } from '@chakra-ui/react'
import { Trans, useTranslation } from 'react-i18next'
import { TurnoutBar, type TurnoutBarProps } from '~components/ui/TurnoutBar'
import type { QuestionParticipation } from '~utils/participation'
import { useParticipationText } from './use-participation-text'

type ParticipantsBarProps = Omit<
  TurnoutBarProps,
  'caption' | 'share' | 'rest' | 'value' | 'max' | 'label' | 'layout'
> & {
  counts: QuestionParticipation
  /** The question is over: the sentence in the past. */
  past: boolean
}

/** How many of a question's participants voted it, over a bar whose empty part is the abstention. */
export const ParticipantsBar = ({ counts, past, ...props }: ParticipantsBarProps) => {
  const { t } = useTranslation()
  const { sentence, percent, abstention, full } = useParticipationText().question(counts, past)
  const known = percent !== undefined

  return (
    <TurnoutBar
      caption={
        known ? (
          // From `lg` the share ends the sentence; below it, it stands in figures at the end of the line.
          <Trans
            i18nKey='votes.participation.question.with_share'
            defaults='{{sentence}}<share>, {{percent}}%</share>'
            values={{ sentence, percent }}
            components={{ share: <Span hideBelow='lg' fontWeight='normal' color='fg.subtle' /> }}
          />
        ) : (
          sentence
        )
      }
      share={known ? t('votes.manage.percent', { defaultValue: '{{percent}}%', percent }) : undefined}
      rest={abstention && <Span color={full ? 'fg.success' : 'fg.muted'}>{abstention}</Span>}
      value={counts.voted}
      max={counts.participants}
      label={
        known
          ? t('votes.participation.question.label', { defaultValue: '{{sentence}}, {{percent}}%', sentence, percent })
          : sentence
      }
      layout='compact'
      {...props}
    />
  )
}
