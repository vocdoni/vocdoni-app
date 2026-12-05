import { Box, Button } from '@chakra-ui/react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { useVoteGate, VoteGateNotice } from '~components/Process/MetadataVerification/VoteGateNotice'
import { useVoterFlow } from '../flow-context'
import { describeAnswer } from '../format'
import { PausedNotice } from '../parts/PausedNotice'
import { QuestionBody } from '../parts/QuestionBody'
import { RoomCastButton, RoomCastError, RoomCastNote, RoomSkipAside, WillVoteHint } from '../parts/RoomCastControls'
import { ScreenHeading, ScreenKicker, VoterScreenFrame } from '../parts/ScreenParts'
import { VoterActionBar } from '../parts/VoterActionBar'

/**
 * The open set of a question-by-question vote, two or more questions (`roomSet`): every question on one screen, each
 * with what will be sent, "No votar aquestes preguntes" and "Enrere" to the room, and one "Emet el vot" that casts
 * them all. No review: the note says it is final.
 */
export const RoomSetScreen = ({ set, paused }: { set: readonly number[]; paused: boolean }) => {
  const { t } = useTranslation()
  const { election, facts, state, moved, lockedNotice, park, skip, castQuestion } = useVoterFlow()
  const allAnswered = set.every((index) => facts.answered[index])
  const openToVote = set.some((index) => !lockedNotice(election.questions[index].id))
  const failed = state.castError !== null && set.some((index) => election.questions[index].id === state.castQuestionId)
  const gate = useVoteGate()
  // The help line of each question that still needs an answer is what the disabled cast points at.
  const baseId = useId()
  const helpIdOf = (index: number) => `${baseId}-help-${index}`

  const noteId = useId()
  const reason = paused
    ? noteId
    : !allAnswered
      ? set
          .filter((index) => !facts.answered[index])
          .map(helpIdOf)
          .join(' ')
      : undefined

  return (
    <VoterScreenFrame kind='roomSet' privateContent>
      {paused && <PausedNotice />}
      <ScreenKicker>{t('voter.room.kicker_set')}</ScreenKicker>
      <ScreenHeading focus={moved}>
        {paused ? t('voter.room.paused_title_set') : t('voter.room.open_title_set')}
      </ScreenHeading>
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
              kicker={
                <ScreenKicker>
                  {paused
                    ? t('voter.room.paused_label', { number: index + 1 })
                    : t('voter.room.open_label', { number: index + 1 })}
                </ScreenKicker>
              }
            />
            <WillVoteHint answer={answer} />
          </Box>
        )
      })}
      <RoomCastError failed={failed} />
      {openToVote && <VoteGateNotice />}
      {openToVote && <RoomSkipAside label={t('voter.room.skip_set')} onSkip={() => skip(set[0])} />}
      <VoterActionBar
        secondary={
          <Button variant='outline' size='ballot' onClick={() => park(set[0])}>
            {t('voter.back')}
          </Button>
        }
        primary={
          <RoomCastButton
            ready={!paused && allAnswered && gate === 'allowed'}
            failed={failed}
            describedBy={reason}
            onCast={() => void castQuestion(set[0])}
          />
        }
        note={<RoomCastNote id={noteId} paused={paused} />}
      />
    </VoterScreenFrame>
  )
}
