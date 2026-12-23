import { Box } from '@chakra-ui/react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { useVoteGate, VoteGateNotice } from '~components/Process/MetadataVerification/VoteGateNotice'
import { useBallotChange } from '../ballot-change-context'
import { useVoterFlow } from '../flow-context'
import { describeAnswer } from '../format'
import { QuestionBody } from '../parts/QuestionBody'
import { RoomCastButton, RoomCastError, RoomCastNote, WillAbstainHint, WillVoteHint } from '../parts/RoomCastControls'
import { ScreenHeading, ScreenKicker, VoterScreenFrame } from '../parts/ScreenParts'
import { VoterActionBar } from '../parts/VoterActionBar'
import { canCastHere, splitGroupCast } from '../voter-flow'

/**
 * A together vote's open set, two or more questions (`roomSet`): every question on one screen, each with what will be
 * sent, and one cast that sends the answered ones. A question left empty is an abstention: it sends nothing and stays
 * open. The note says it is final; a voter who does not cast sends nothing.
 */
export const RoomSetScreen = ({ set }: { set: readonly number[] }) => {
  const { t } = useTranslation()
  const { election, facts, state, moved, lockedNotice, castGroup } = useVoterFlow()
  const { send, skip, incomplete } = splitGroupCast(set, facts.answered, state.answers)
  const ready = send.length > 0 && incomplete.length === 0
  const failed = state.castError !== null && set.some((index) => election.questions[index].id === state.castQuestionId)
  const openToVote = set.some((index) => !lockedNotice(election.questions[index].id))
  const gate = useVoteGate()
  // A correction the voter has not read yet holds the vote until "Got it".
  const corrected = !!useBallotChange()?.changes.length
  // The off cast points at the help lines of the questions started and not valid, or of all when none is answered.
  const baseId = useId()
  const helpIdOf = (index: number) => `${baseId}-help-${index}`

  const noteId = useId()
  // Ready, the cast is described by the note under it: the vote is final.
  const reason = ready ? noteId : (incomplete.length ? incomplete : set).map(helpIdOf).join(' ')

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
            {skip.includes(index) ? (
              ready && canCastHere(question) && <WillAbstainHint />
            ) : (
              <WillVoteHint answer={answer} />
            )}
          </Box>
        )
      })}
      <RoomCastError failed={failed} />
      {openToVote && <VoteGateNotice />}
      <VoterActionBar
        primary={
          <RoomCastButton
            ready={ready && gate === 'allowed' && !corrected}
            failed={failed}
            describedBy={reason}
            onCast={() => void castGroup()}
          />
        }
        note={<RoomCastNote id={noteId} paused={false} />}
      />
    </VoterScreenFrame>
  )
}
