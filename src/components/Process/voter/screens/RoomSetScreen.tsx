import { Box } from '@chakra-ui/react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { useVoterFlow } from '../flow-context'
import { describeAnswer } from '../format'
import { QuestionBody } from '../parts/QuestionBody'
import {
  AwaitingKeysHint,
  RoomCastButton,
  RoomCastError,
  RoomCastNote,
  WillAbstainHint,
  WillVoteHint,
} from '../parts/RoomCastControls'
import { ScreenHeading, ScreenKicker, VoterScreenFrame } from '../parts/ScreenParts'
import { VoterActionBar } from '../parts/VoterActionBar'
import { canCastHere, isAwaitingKeys, splitGroupCast } from '../voter-flow'

/**
 * A together vote's open set, two or more questions (`roomSet`): every question on one screen, each with what will be
 * sent, and one cast that sends the answered ones. A question left empty is an abstention: it sends nothing and stays
 * open. The note says it is final; a voter who does not cast sends nothing.
 */
export const RoomSetScreen = ({ set }: { set: readonly number[] }) => {
  const { t } = useTranslation()
  const { election, facts, state, moved, lockedNotice, castGroup } = useVoterFlow()
  const questions = facts.room?.questions ?? []
  const { send, skip, incomplete } = splitGroupCast(set, facts.answered, state.answers)
  // A waiting question blocks the cast only once it is answered: `vote()` refuses the whole call.
  const awaiting = send.filter((index) => isAwaitingKeys(questions[index]))
  const ready = send.length > 0 && incomplete.length === 0 && awaiting.length === 0
  const failed = state.castError !== null && set.some((index) => election.questions[index].id === state.castQuestionId)
  // The off cast points at the help lines of the questions started and not valid, else at the lines of the answered ones
  // waiting for their keys, or at every help line when none is answered.
  const baseId = useId()
  const helpIdOf = (index: number) => `${baseId}-help-${index}`
  const awaitingIdOf = (index: number) => `${baseId}-keys-${index}`

  const noteId = useId()
  // Ready, the cast is described by the note under it: the vote is final.
  const blockedBy = incomplete.length ? incomplete.map(helpIdOf) : awaiting.map(awaitingIdOf)
  const reason = ready ? noteId : (blockedBy.length ? blockedBy : set.map(helpIdOf)).join(' ')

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
            {isAwaitingKeys(questions[index]) ? (
              <AwaitingKeysHint id={awaitingIdOf(index)} />
            ) : skip.includes(index) ? (
              ready && canCastHere(question) && <WillAbstainHint />
            ) : (
              <WillVoteHint answer={answer} />
            )}
          </Box>
        )
      })}
      <RoomCastError failed={failed} />
      <VoterActionBar
        primary={<RoomCastButton ready={ready} failed={failed} describedBy={reason} onCast={() => void castGroup()} />}
        note={<RoomCastNote id={noteId} paused={false} />}
      />
    </VoterScreenFrame>
  )
}
