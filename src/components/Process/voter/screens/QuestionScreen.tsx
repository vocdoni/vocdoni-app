import { Alert, Button, Card, VisuallyHidden } from '@chakra-ui/react'
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useVoteGate, VoteGateNotice } from '~components/Process/MetadataVerification/VoteGateNotice'
import { useBallotChange } from '../ballot-change-context'
import { useVoterFlow } from '../flow-context'
import { describeAnswer } from '../format'
import { KeepCodes } from '../parts/KeepCodes'
import { PausedNotice } from '../parts/PausedNotice'
import { QuestionBody } from '../parts/QuestionBody'
import { QuestionReadOnly } from '../parts/QuestionReadOnly'
import { ReceiptActions, receiptEntriesOf } from '../parts/ReceiptCard'
import { RoomCastButton, RoomCastError, RoomCastNote, WillVoteHint } from '../parts/RoomCastControls'
import { RoomCastNotice } from '../parts/RoomCastNotice'
import { ScreenKicker, VoterScreenFrame } from '../parts/ScreenParts'
import { VoterActionBar } from '../parts/VoterActionBar'
import { questionBefore, roomGroup, stepAfter } from '../voter-flow'

/**
 * One question of the walk. Votable: its ballot, "Vote" and "Abstain on this question" (which casts nothing); a locked
 * one (a signed vote waits to be sent again) has "Try again" and "Next". Read-only: its state, record, receipt, result
 * and "Next". A change between the two happens in place: the focus stays and a polite region says so.
 */
export const QuestionScreen = ({ index, votable }: { index: number; votable: boolean }) => {
  const { t } = useTranslation()
  const { election, facts, state, walk, casting, anonymous, voteIds, lockedNotice, goTo, castQuestion, clearAnswer } =
    useVoterFlow()
  const question = election.questions[index]
  const questions = facts.room?.questions ?? []
  const entry = questions[index]
  const group = roomGroup(questions)
  const notice = votable ? lockedNotice(question.id) : undefined
  const answered = facts.answered[index] || !!notice
  const failed = state.castError !== null && state.castQuestionId === question.id
  const gate = useVoteGate()
  // A correction the voter has not read yet holds the vote until "Got it".
  const corrected = !!useBallotChange()?.changes.length
  const previous = questionBefore(questions, { name: 'question', index })
  const after = stepAfter(questions, index)
  const position = walk.indexOf(index) + 1

  // Only the heading of the screen's first paint takes the focus: a change in place keeps it where it is.
  const [fresh, setFresh] = useState(true)
  useEffect(() => setFresh(false), [])
  // The questions votable when the voter reached this screen: one that opens later is announced, never followed.
  const [arrival] = useState(() => group.map((at) => questions[at].id))
  const opened = votable ? [] : group.filter((at) => !arrival.includes(questions[at].id))
  // Said once the question changes in place, never on the first paint.
  const was = useRef(votable)
  const [change, setChange] = useState('')
  useEffect(() => {
    if (was.current === votable) return
    was.current = votable
    setChange(
      votable ? t('voter.walk.opened', { number: index + 1 }) : t('voter.walk.not_votable', { number: index + 1 })
    )
  }, [votable, index, t])

  const helpId = useId()
  const noteId = useId()
  const answer = notice
    ? ''
    : describeAnswer(question, state.answers[String(index)], { blank: t('voter.question.blank'), ranked: () => '' })
  const record = entry?.cast === 'lost' || entry?.cast === 'unknown' || entry?.cast === 'late' ? entry.cast : null
  const ownCode = anonymous && !state.justCast && voteIds[question.id]
  const keepCodes = anonymous && state.justCast && Object.keys(voteIds).length > 0

  // The main action on a read-only question; beside "Try again" on a locked one, where "Abstain" would be.
  const next = (variant: 'solid' | 'outline') => (
    <Button variant={variant} size='ballot' disabled={casting} onClick={() => goTo(after)}>
      {after.name === 'summary' ? t('voter.walk.to_summary') : t('voter.walk.next')}
    </Button>
  )

  return (
    <VoterScreenFrame kind='question' votable={votable} privateContent>
      {facts.wholePause && <PausedNotice />}
      {keepCodes && <KeepCodes />}
      {opened.length > 0 && (
        <Alert.Root status='info' layout='ballot' mb='6' role='status'>
          <Alert.Content>
            <Alert.Description>
              {opened.length > 1
                ? t('voter.walk.opened_many', { count: opened.length })
                : t('voter.walk.opened', { number: opened[0] + 1 })}{' '}
              <Button
                variant='text-action'
                disabled={casting}
                onClick={() => goTo({ name: 'question', index: opened[0] })}
              >
                {t('voter.room.vote_question', { number: opened[0] + 1 })}
              </Button>
            </Alert.Description>
          </Alert.Content>
        </Alert.Root>
      )}
      <VisuallyHidden aria-live='polite'>{change}</VisuallyHidden>
      {votable ? (
        <>
          <QuestionBody
            index={index}
            helpId={helpId}
            focus={fresh ? undefined : false}
            kicker={
              walk.length > 1 ? (
                <ScreenKicker wide>
                  {t('voter.progress.question', { current: position, total: walk.length })}
                </ScreenKicker>
              ) : undefined
            }
          />
          <WillVoteHint answer={answer} />
          <RoomCastError failed={failed} />
          <VoteGateNotice />
        </>
      ) : (
        <>
          <RoomCastError failed={failed} />
          <QuestionReadOnly index={index} heading focus={fresh ? undefined : false} />
          {record && <RoomCastNotice kind={record} />}
          {ownCode && (
            <Card.Root variant='ballot' mt='4' className='ph-no-capture'>
              <ReceiptActions entries={receiptEntriesOf(election, { [question.id]: ownCode })} />
            </Card.Root>
          )}
        </>
      )}
      <VoterActionBar
        secondary={
          previous !== undefined ? (
            <Button
              variant='outline'
              size='ballot'
              disabled={casting}
              onClick={() => goTo({ name: 'question', index: previous })}
            >
              {t('voter.room.read_prev')}
            </Button>
          ) : undefined
        }
        primary={
          votable ? (
            <RoomCastButton
              ready={answered && gate === 'allowed' && !corrected}
              failed={failed || !!notice}
              describedBy={answered ? noteId : helpId}
              label={t('voter.walk.vote')}
              onCast={() => void castQuestion(index)}
            />
          ) : (
            next('solid')
          )
        }
        tertiary={
          votable ? (
            notice ? (
              next('outline')
            ) : (
              <Button
                variant='outline'
                size='ballot'
                disabled={casting}
                onClick={() => {
                  // An abstention leaves nothing chosen, so coming back, the summary and the rail show no answer.
                  clearAnswer(index)
                  goTo(after)
                }}
              >
                {t('voter.walk.abstain')}
              </Button>
            )
          ) : undefined
        }
        note={
          votable ? (
            <>
              <RoomCastNote id={noteId} paused={false} />
              {!notice && <> {t('voter.walk.abstain_note')}</>}
            </>
          ) : undefined
        }
      />
    </VoterScreenFrame>
  )
}
