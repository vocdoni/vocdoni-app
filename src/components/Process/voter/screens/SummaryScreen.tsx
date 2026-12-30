import { Box, Button, Flex, Heading, Link } from '@chakra-ui/react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { SuccessDisc } from '~components/ui/SuccessDisc'
import { useVoterFlow } from '../flow-context'
import { textOf } from '../format'
import { BallotEditedTag, VotedChanges } from '../parts/BallotChangeNotice'
import { KeepCodes } from '../parts/KeepCodes'
import { PausedNotice } from '../parts/PausedNotice'
import { QuestionTag, useQuestionRecord } from '../parts/QuestionReadOnly'
import { QuestionResultCard } from '../parts/QuestionResultCard'
import { QuestionVote } from '../parts/QuestionVote'
import { LockedVoteNotice, useReceiptState } from '../parts/ReceiptHead'
import { WillVoteHint } from '../parts/RoomCastControls'
import { ScreenHeading, ScreenHelp, ScreenKicker, VoterScreenFrame } from '../parts/ScreenParts'
import { questionResultShown } from '../question-result'
import { roomGroup } from '../voter-flow'

/**
 * One question of the walk on the summary, with no options: its number, state, title, the answer this session cast,
 * its receipt and result. The title and the button beside it ("Vote" while it is votable) open its screen.
 */
const SummaryQuestion = ({ index, votable }: { index: number; votable: boolean }) => {
  const { t } = useTranslation()
  const { election, casting, goTo } = useVoterFlow()
  const titleId = useId()
  const question = election.questions[index]
  // A votable question reads "Open. You haven't voted on it.": the summary is where a question left comes back.
  const { entry, tag, muted, answer } = useQuestionRecord(index, { skipped: true })
  const number = index + 1
  const open = () => goTo({ name: 'question', index })

  return (
    // data-question-index, data-votable: the e2e reaches a question's block, its "Vote" and its result by these, as
    // their names are translated copy.
    <Box as='section' aria-labelledby={titleId} mt='10' data-question-index={index} data-votable={votable}>
      <ScreenKicker>{t('voter.walk.question_number', { number })}</ScreenKicker>
      <QuestionTag tag={tag} />
      <BallotEditedTag index={index} />
      {/* The title opens the question too, as the button beside it does. */}
      <Flex mt='1.5' gap='4' wrap='wrap' justify='space-between' align='center'>
        <Heading
          as='h2'
          id={titleId}
          textStyle='ballot-open-title'
          flex='1'
          minW='48'
          color={muted ? 'fg.muted' : undefined}
        >
          <Link asChild variant='title'>
            <button type='button' disabled={casting} onClick={open}>
              {textOf(question.title as Parameters<typeof textOf>[0])}
            </button>
          </Link>
        </Heading>
        {votable ? (
          <Button
            size='ballot-sm'
            aria-label={t('voter.room.vote_question', { number })}
            disabled={casting}
            onClick={open}
          >
            {t('voter.walk.vote')}
          </Button>
        ) : (
          <Button
            variant='outline'
            size='ballot-sm'
            aria-label={t('voter.walk.view_question_label', { number })}
            disabled={casting}
            onClick={open}
          >
            {t('voter.walk.view_question')}
          </Button>
        )}
      </Flex>
      <WillVoteHint answer={answer} sent />
      <QuestionVote index={index} />
      {entry && questionResultShown(election, question, entry) && <QuestionResultCard index={index} />}
    </Box>
  )
}

/**
 * The end of the walk: a head that thanks the voter once nothing is left to vote and a cast of this session landed,
 * then every question of the walk as a compact block. An anonymous census keeps the codes' warning, copy and download
 * while a code is held, with each code in full right after a cast.
 */
export const SummaryScreen = () => {
  const { t } = useTranslation()
  const { facts, state, walk, moved } = useVoterFlow()
  const questions = facts.room?.questions ?? []
  const votable = roomGroup(questions)
  const { recorded, hasCodes, lost, locked, keepCodes, unseen } = useReceiptState()
  // A question that opened since the last cast takes the thanks back: something is left to vote.
  const thanks = state.castDone && votable.length === 0 && !lost && !unseen

  return (
    <VoterScreenFrame kind='summary' privateContent>
      {facts.wholePause && <PausedNotice />}
      {/* data-testid: the e2e helpers wait for the receipts here and read every code of the walk from it. */}
      <Box data-testid='vote-receipt'>
        {thanks && <SuccessDisc />}
        <ScreenHeading focus={moved} mt={thanks ? '5' : undefined}>
          {thanks ? t('voter.receipt.title') : t('voter.walk.summary')}
        </ScreenHeading>
        {thanks && (
          <ScreenHelp>
            {keepCodes
              ? t('voter.receipt.help_anonymous', { count: recorded })
              : t('voter.receipt.help', { count: recorded })}
          </ScreenHelp>
        )}
        {/* What a code is for: each question's own code card has no room to say it. */}
        {!keepCodes && hasCodes && <ScreenHelp>{t('voter.walk.summary_note', { count: recorded })}</ScreenHelp>}
        <VotedChanges lost={lost} />
        <LockedVoteNotice locked={locked} />
        {keepCodes && <KeepCodes actionsOnly={!state.justCast} />}
        {walk.map((index) => (
          <SummaryQuestion key={index} index={index} votable={votable.includes(index)} />
        ))}
      </Box>
    </VoterScreenFrame>
  )
}
