import { Box, Heading, useSlotRecipe } from '@chakra-ui/react'
import { BallotType, tryInferQuestionBallotType } from '@vocdoni/ballot'
import { getQuestionChoiceMeta, hasExtendedChoiceMeta, QuestionChoice } from '@vocdoni/react-components'
import { useTranslation } from 'react-i18next'
import { Markdown } from '~components/ui/Markdown'
import { useVoterFlow } from '../flow-context'
import { describeAnswer, textOf } from '../format'
import { roomRowOf } from '../room'
import { questionTitleId } from '../voter-components'
import { WillVoteHint } from './RoomCastControls'
import { noteText } from './RoomRail'
import { ScreenHeading, ScreenHelp, ScreenKicker } from './ScreenParts'
import { VoterDescription } from './VoterDescription'

/**
 * A question the voter cannot answer now, read-only: its state, title, description and options, disabled. A question
 * whose cast landed in this session ticks that answer (a ranking says it in words); after a reload nothing holds it.
 * `heading`: the screen's own h1 (one question on the screen), else an h2 among others.
 */
export const QuestionReadOnly = ({ index, heading = false }: { index: number; heading?: boolean }) => {
  const { t } = useTranslation()
  const { election, facts, state, moved } = useVoterFlow()
  const styles = useSlotRecipe({ key: 'ElectionQuestions' })({ layout: 'voter' })
  const question = election.questions[index]
  const entry = facts.room?.questions[index]
  const note = entry ? roomRowOf(entry, state.skipped.includes(entry.id)).note : null
  const title = textOf(question.title as Parameters<typeof textOf>[0])
  const description = textOf(question.description as Parameters<typeof textOf>[0])
  const titleId = questionTitleId(String(index))
  const type = tryInferQuestionBallotType(question as Parameters<typeof tryInferQuestionBallotType>[0])
  const multiple = type === BallotType.MultiChoice || type === BallotType.Approval
  // Only a vote this session landed names its answer: one found already voted is another device's.
  const landed =
    entry?.cast === 'recorded' && !state.dropped.some((drop) => drop.questionId === entry.id)
      ? state.landed[String(index)]
      : undefined
  // A ranking reads as positions, not ticks: it keeps the "You voted" line, as does a vote that ticks nothing (blank).
  const chosen = type === BallotType.Ranked ? [] : [landed ?? []].flat()
  const ticked = question.choices.some((choice) => chosen.includes(String(choice.value)))
  const sent =
    landed !== undefined && !ticked
      ? describeAnswer(
          question,
          landed,
          {
            blank: t('voter.question.blank'),
            ranked: (position: number, label: string) => t('voter.answer.ranked_item', { position, label }),
          },
          { positions: true }
        )
      : ''
  const grid = question.choices.some((choice) => !!getQuestionChoiceMeta(choice).image)
  const presentation = question.choices.some(hasExtendedChoiceMeta) ? 'extended' : 'basic'

  return (
    <>
      {note && <ScreenKicker>{noteText(t, note)}</ScreenKicker>}
      {heading ? (
        <ScreenHeading focus={moved} id={titleId}>
          {title}
        </ScreenHeading>
      ) : (
        <Heading as='h2' id={titleId} textStyle='ballot-open-title' mt='1.5'>
          {title}
        </Heading>
      )}
      {description ? (
        <VoterDescription mt='2.5'>
          <Markdown>{description}</Markdown>
        </VoterDescription>
      ) : null}
      <Box css={styles.container}>
        <Box role='group' aria-labelledby={titleId} aria-disabled css={styles.stack}>
          {question.choices.map((choice) => (
            <QuestionChoice
              key={choice.value}
              choice={choice}
              value={String(choice.value)}
              controlType={multiple ? 'checkbox' : 'radio'}
              selectionMode={multiple ? 'multiple' : 'single'}
              presentation={presentation}
              compact={!grid}
              dataAttrs={{ 'data-layout': grid ? 'grid' : 'list' }}
              selected={chosen.includes(String(choice.value))}
              disabled
              onSelect={() => undefined}
            />
          ))}
        </Box>
      </Box>
      <WillVoteHint answer={sent} sent />
      {entry && state.votedElsewhere.includes(entry.id) && <ScreenHelp>{t('voter.room.voted_elsewhere')}</ScreenHelp>}
    </>
  )
}
