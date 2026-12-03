import { Button } from '@chakra-ui/react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { useVoteGate, VoteGateNotice } from '~components/Process/MetadataVerification/VoteGateNotice'
import { useVoterFlow } from '../flow-context'
import { describeAnswer } from '../format'
import { PausedNotice } from '../parts/PausedNotice'
import { QuestionBody } from '../parts/QuestionBody'
import { RoomCastButton, RoomCastError, RoomCastNote, RoomSkipAside, WillVoteHint } from '../parts/RoomCastControls'
import { ScreenKicker, VoterScreenFrame } from '../parts/ScreenParts'
import { VoterActionBar } from '../parts/VoterActionBar'

/**
 * Frame 2 of a question-by-question vote (board V4VoterWideLive 2; weight V4VoterWideMore 6; paused 2): the open
 * question, what will be sent ("Votaràs: A favor"), "No votar aquesta pregunta" set apart (it casts nothing, R12),
 * "Enrere" to the room and "Emet el vot", which casts the open set. One eligible open question is the room's own; two or
 * more are answered in the stepped form (`roomFormSet`), or on one screen (RoomSetScreen) when the vote shows them
 * together. No review: the note says it is final.
 */
export const RoomQuestionScreen = ({ index, paused }: { index: number; paused: boolean }) => {
  const { t } = useTranslation()
  const { election, facts, state, lockedNotice, park, skip, castQuestion } = useVoterFlow()
  const question = election.questions[index]
  const notice = lockedNotice(question.id)
  const answered = facts.answered[index] || !!notice
  const answer = notice
    ? ''
    : describeAnswer(question, state.answers[String(index)], { blank: t('voter.question.blank'), ranked: () => '' })
  const failed = state.castError !== null && state.castQuestionId === question.id
  const gate = useVoteGate()

  const noteId = useId()
  const helpId = useId()
  const reason = paused ? noteId : !answered ? helpId : undefined

  return (
    <VoterScreenFrame kind='roomQuestion' privateContent>
      {paused && <PausedNotice />}
      <QuestionBody
        index={index}
        helpId={helpId}
        kicker={
          <ScreenKicker wide>
            {paused
              ? t('voter.room.paused_label', { number: index + 1 })
              : t('voter.room.open_label', { number: index + 1 })}
          </ScreenKicker>
        }
      />
      <WillVoteHint answer={answer} />
      <RoomCastError failed={failed} />
      {!notice && <VoteGateNotice />}
      {!notice && <RoomSkipAside label={t('voter.room.skip')} onSkip={() => skip(index)} />}
      <VoterActionBar
        secondary={
          <Button variant='outline' size='ballot' onClick={() => park(index)}>
            {t('voter.back')}
          </Button>
        }
        primary={
          <RoomCastButton
            ready={!paused && answered && gate === 'allowed'}
            failed={failed}
            describedBy={reason}
            onCast={() => void castQuestion(index)}
          />
        }
        note={<RoomCastNote id={noteId} paused={paused} />}
      />
    </VoterScreenFrame>
  )
}
