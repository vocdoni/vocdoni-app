import { Box, VisuallyHidden } from '@chakra-ui/react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { useVoteGate, VoteGateNotice } from '~components/Process/MetadataVerification/VoteGateNotice'
import { useBallotChange } from '../ballot-change-context'
import { useVoterFlow } from '../flow-context'
import { describeAnswer, formatQuestionNumbers } from '../format'
import { KeepCodes } from '../parts/KeepCodes'
import { PausedNotice } from '../parts/PausedNotice'
import { QuestionBody } from '../parts/QuestionBody'
import { QuestionReadOnly } from '../parts/QuestionReadOnly'
import { RoomCastButton, RoomCastError, RoomCastNote, WillAbstainHint, WillVoteHint } from '../parts/RoomCastControls'
import { ScreenHeading, ScreenKicker, VoterScreenFrame } from '../parts/ScreenParts'
import { VoterActionBar } from '../parts/VoterActionBar'
import { canCastHere, isRoomCast, isRoomEligible, roomGroup, splitGroupCast } from '../voter-flow'

/**
 * A together vote's questions on one screen (`roomAll`): the open ones answerable, the rest read-only with their state
 * and result. One cast sends the open ones that are answered (`castGroup`), the rest stay open; no skip and no "Back".
 * Never remounted while the vote runs, so a question that opens or closes changes in place and the live region says so.
 */
export const RoomAllScreen = () => {
  const { t, i18n } = useTranslation()
  const { election, facts, state, moved, lockedNotice, castGroup, anonymous, voteIds } = useVoterFlow()
  const questions = facts.room?.questions ?? []
  // The anonymous code exists only in this session: shown as soon as one of its votes lands, as a question of the walk does.
  const keepCode = anonymous && questions.some((question) => isRoomCast(question) && !!voteIds[question.id])
  const group = roomGroup(questions)
  const paused = !!facts.wholePause
  const { send, skip, incomplete } = splitGroupCast(group, facts.answered, state.answers)
  const ready = !paused && send.length > 0 && incomplete.length === 0
  const failed = state.castError !== null
  const gate = useVoteGate()
  // A correction the voter has not read yet holds the vote until "Got it".
  const corrected = !!useBallotChange()?.changes.length
  const baseId = useId()
  const helpIdOf = (index: number) => `${baseId}-help-${index}`
  const noteId = useId()
  const reason =
    paused || !group.length
      ? noteId
      : !ready
        ? (incomplete.length ? incomplete : group).map(helpIdOf).join(' ')
        : undefined

  return (
    <VoterScreenFrame kind='roomAll' privateContent>
      {paused && <PausedNotice />}
      {group.length > 1 && <ScreenKicker>{t('voter.room.kicker_set')}</ScreenKicker>}
      <ScreenHeading focus={moved}>
        {paused
          ? t('voter.room.paused_title_set')
          : group.length > 1
            ? t('voter.room.open_title_set')
            : group.length
              ? t('voter.room.open_title')
              : t('voter.room.none_title')}
      </ScreenHeading>
      <VisuallyHidden aria-live='polite'>
        {group.length
          ? t('voter.room.open_now', {
              numbers: formatQuestionNumbers(
                group.map((index) => index + 1),
                i18n.language
              ),
            })
          : t('voter.room.none_title')}
      </VisuallyHidden>
      {questions.map((question, index) => {
        if (!isRoomEligible(question)) return null
        if (!group.includes(index)) {
          return (
            <Box key={question.id} mt='10'>
              <QuestionReadOnly index={index} />
            </Box>
          )
        }
        const notice = lockedNotice(question.id)
        const answer = notice
          ? ''
          : describeAnswer(election.questions[index], state.answers[String(index)], {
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
              ready && canCastHere(election.questions[index]) && <WillAbstainHint />
            ) : (
              <WillVoteHint answer={answer} />
            )}
          </Box>
        )
      })}
      {keepCode && <KeepCodes actionsOnly />}
      <RoomCastError failed={failed} />
      {group.length > 0 && <VoteGateNotice />}
      <VoterActionBar
        primary={
          <RoomCastButton
            ready={ready && gate === 'allowed' && !corrected}
            failed={failed}
            describedBy={reason}
            onCast={() => void castGroup()}
          />
        }
        note={
          paused || group.length ? (
            <RoomCastNote id={noteId} paused={paused} />
          ) : (
            <span id={noteId}>{t('voter.room.none_body')}</span>
          )
        }
      />
    </VoterScreenFrame>
  )
}
