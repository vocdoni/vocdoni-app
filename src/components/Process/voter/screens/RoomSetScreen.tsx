import { Box, Button } from '@chakra-ui/react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { useVoterFlow } from '../flow-context'
import { describeAnswer } from '../format'
import { QuestionBody } from '../parts/QuestionBody'
import { RoomCastButton, RoomCastError, RoomCastNote, RoomSkipAside, WillVoteHint } from '../parts/RoomCastControls'
import { ScreenHeading, ScreenKicker, VoterScreenFrame } from '../parts/ScreenParts'
import { VoterActionBar } from '../parts/VoterActionBar'

/**
 * A together vote's open set, two or more questions (`roomSet`): every question on one screen, each with what will be
 * sent, "Do not vote on these questions" and "Back", and one cast that sends them all. The note says it is final.
 */
export const RoomSetScreen = ({ set }: { set: readonly number[] }) => {
  const { t } = useTranslation()
  const { election, facts, state, moved, lockedNotice, park, skip, castGroup } = useVoterFlow()
  const allAnswered = set.every((index) => facts.answered[index])
  const failed = state.castError !== null && set.some((index) => election.questions[index].id === state.castQuestionId)
  // The help line of each question that still needs an answer is what the disabled cast points at.
  const baseId = useId()
  const helpIdOf = (index: number) => `${baseId}-help-${index}`

  const noteId = useId()
  // Answered, the cast is described by the note under it: the vote is final.
  const reason = !allAnswered
    ? set
        .filter((index) => !facts.answered[index])
        .map(helpIdOf)
        .join(' ')
    : noteId

  return (
    <VoterScreenFrame kind='roomSet' privateContent>
      <ScreenKicker>{t('voter.room.kicker_set')}</ScreenKicker>
      <ScreenHeading focus={moved}>{t('voter.room.open_title_set')}</ScreenHeading>
      {set.map((index) => {
        const question = election.questions[index]
        const notice = lockedNotice(question.id)
        const answer = notice
          ? ''
          : describeAnswer(question, state.answers[String(index)], {
              blank: t('voter.question.blank'),
              ranked: () => '',
            })
        return (
          <Box key={question.id} mt='10'>
            <QuestionBody
              index={index}
              inSet
              helpId={helpIdOf(index)}
              kicker={<ScreenKicker>{t('voter.room.open_label', { number: index + 1 })}</ScreenKicker>}
            />
            <WillVoteHint answer={answer} />
          </Box>
        )
      })}
      <RoomCastError failed={failed} />
      {set.some((index) => !lockedNotice(election.questions[index].id)) && (
        <RoomSkipAside label={t('voter.room.skip_set')} onSkip={() => skip(set[0])} />
      )}
      <VoterActionBar
        secondary={
          <Button variant='outline' size='ballot' onClick={() => park(set[0])}>
            {t('voter.back')}
          </Button>
        }
        primary={
          <RoomCastButton ready={allAnswered} failed={failed} describedBy={reason} onCast={() => void castGroup()} />
        }
        note={<RoomCastNote id={noteId} paused={false} />}
      />
    </VoterScreenFrame>
  )
}
