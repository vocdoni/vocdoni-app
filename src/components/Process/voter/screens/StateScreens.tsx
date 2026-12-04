import { Alert, Box, Button, Card, Spinner, Status, Text, VisuallyHidden } from '@chakra-ui/react'
import { resolveEndDate } from '@vocdoni/api-client'
import { useReactComponentsLocalize } from '@vocdoni/react-components'
import { useId, type ComponentProps, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SuccessDisc } from '~components/ui/SuccessDisc'
import { useAppEnv } from '~src/app-env'
import { isQuestionByQuestion } from '~src/types/voting-process'
import { closedAt } from '~utils/vote-state'
import { useVoterFlow } from '../flow-context'
import { formatVoteDay, formatVoteTime, textOf, voterTurnout, type Turnout } from '../format'
import { CheckVoteAction } from '../parts/CheckVoteAction'
import {
  InlineAction,
  LocalText,
  NoticeCard,
  ScreenHeading,
  ScreenHelp,
  ScreenHint,
  ScreenKicker,
  VoterScreenFrame,
} from '../parts/ScreenParts'
import { ReceiptCard } from '../parts/ReceiptCard'
import { useShowResultsAction } from '../parts/ShowResultsButton'
import { VotedQuestions } from '../parts/VotedQuestions'
import { VoterActionBar } from '../parts/VoterActionBar'
import { hasExplorerFor } from '../receipt'
import { heldByDrop, type VoterScreenKind } from '../voter-flow'

type CentredProps = {
  kind: VoterScreenKind
  kicker?: ReactNode
  /** Rendered before the heading (the success disc). */
  lead?: ReactNode
  /** The heading's top margin, when the board's differs from the default. */
  headingMt?: ComponentProps<typeof ScreenHeading>['mt']
  title: ReactNode
  body?: ReactNode
  children?: ReactNode
  privateContent?: boolean
}

/** The boards' centred pattern for a state (kicker or status line, title, sentence, an optional card or button). */
const Centred = ({ kind, kicker, lead, headingMt, title, body, children, privateContent }: CentredProps) => {
  const { moved } = useVoterFlow()
  return (
    <VoterScreenFrame kind={kind} privateContent={privateContent}>
      {lead}
      {kicker}
      <ScreenHeading focus={moved} mt={headingMt}>
        {title}
      </ScreenHeading>
      {body ? <ScreenHelp>{body}</ScreenHelp> : null}
      {children}
    </VoterScreenFrame>
  )
}

const useVoteTexts = () => {
  const { i18n } = useTranslation()
  const { election, brand } = useVoterFlow()
  const day = (date: Date, reference?: Date) => formatVoteDay(date, i18n.language, { reference })
  const time = (date: Date, zone = false) => formatVoteTime(date, i18n.language, { zone })
  return { title: textOf(election.title as Parameters<typeof textOf>[0]), organization: brand.name, day, time }
}

/** "Hi van votar 221 de 312 persones.": the count e2e reads, when the deployment shows counts. */
const TurnoutLine = ({ turnout }: { turnout: Turnout }) => {
  const { t } = useTranslation()
  return (
    // data-testid: the count is interpolated in a plural sentence; the e2e observer reads the number from here.
    <Text as='span' data-testid='process-vote-count'>
      {turnout.atLeast
        ? turnout.total
          ? t('voter.closed.turnout_any', { count: turnout.count, total: turnout.total })
          : t('voter.closed.turnout_any_count', { count: turnout.count })
        : turnout.total
          ? t('voter.closed.turnout', { count: turnout.count, total: turnout.total })
          : t('voter.closed.turnout_count', { count: turnout.count })}
    </Text>
  )
}

export const CheckingScreen = () => {
  const { t } = useTranslation()
  const labelId = useId()
  return (
    <VoterScreenFrame kind='checking'>
      {/* The status carries the name; the spinner is decoration (axe aria-prohibited-attr on a role-less label). */}
      <Box display='flex' justifyContent='center' py='16' role='status' aria-labelledby={labelId}>
        <Spinner size='lg' aria-hidden css={{ _motionReduce: { animationDuration: 'instant' } }} />
        <VisuallyHidden id={labelId}>{t('voter.checking')}</VisuallyHidden>
      </Box>
    </VoterScreenFrame>
  )
}

export const UnavailableScreen = ({ refused = false }: { refused?: boolean }) => {
  const { t } = useTranslation()
  const body = refused ? t('voter.unavailable.refused_body') : t('voter.unavailable.body')
  return <Centred kind='unavailable' title={t('voter.unavailable.title')} body={body} />
}

/** Board V4VoterWideLive 6: the dates with the time zone, so a wrong device clock shows (audit F18). */
export const UpcomingScreen = () => {
  const { t } = useTranslation()
  const { election } = useVoterFlow()
  const { title, organization, day, time } = useVoteTexts()
  const start = election.startDate ? new Date(election.startDate) : undefined
  const end = resolveEndDate(election)
  return (
    <Centred
      kind='upcoming'
      kicker={organization ? <ScreenKicker>{organization}</ScreenKicker> : undefined}
      title={title}
      body={
        start && end ? (
          <LocalText>
            {t('voter.upcoming.sentence', {
              startDate: day(start),
              startTime: time(start, true),
              endDate: day(end, start),
              endTime: time(end, true),
            })}
          </LocalText>
        ) : undefined
      }
    >
      <NoticeCard title={t('voter.upcoming.card_title')}>{t('voter.upcoming.card_body')}</NoticeCard>
    </Centred>
  )
}

/**
 * What a cast that failed as the vote closed left on chain, in one true sentence (gate F6, gate-2 N2): nothing, some
 * questions (how many, with their codes), or not known (it may have landed: "Comprova el teu vot" asks again). Once
 * every question is on chain (a vote from another device, or one recovered at the end) nothing is said about it.
 * A cast held open by a dropped answer (`heldByDrop`) shows its codes too, as the review does.
 */
const useFailedCast = () => {
  const { t } = useTranslation()
  const { election, state, chain } = useVoterFlow()
  // A question-by-question voter cast only the questions they tried: one never cast is not an answer that failed.
  const byQuestion = isQuestionByQuestion(election)
  const records = election.questions.flatMap((question, index) => {
    const record = chain[index] ?? 'missing'
    // Never asked to vote it (its eligibility): not one the cast left missing.
    if (record === 'missing' && state.ineligible.includes(question.id)) return []
    const tried = !byQuestion || record !== 'missing' || question.id === state.castQuestionId
    return tried ? [record] : []
  })
  const total = records.length
  const recorded = records.filter((record) => record === 'recorded').length
  const unknown = records.filter((record) => record === 'unknown').length
  const failed = state.castError !== null && recorded < total
  let sentence = t('voter.closed.not_cast')
  if (unknown > 0) {
    sentence =
      recorded > 0 ? t('voter.closed.partly_unconfirmed', { count: recorded, total }) : t('voter.closed.unconfirmed')
  } else if (recorded > 0) {
    sentence = t('voter.closed.partly_cast', { count: recorded, total })
  }
  return {
    failed,
    unknown: failed && unknown > 0,
    sentence,
    receipt: (state.castError !== null || heldByDrop(state)) && recorded > 0,
  }
}

/**
 * Board V4VoterWideLive 8, with "Comprova el teu vot" (owner ruling). A cast that failed as the vote closed says what
 * it left on chain here (`useFailedCast`): the review that would show its error is gone, and nothing will be re-sent.
 */
export const ClosedScreen = () => {
  const { t } = useTranslation()
  const env = useAppEnv()
  const { election, facts, state, anonymous } = useVoterFlow()
  const resultsAction = useShowResultsAction()
  const { title, organization, day, time } = useVoteTexts()
  const end = closedAt(election)
  const turnout = voterTurnout(election, env)
  const cast = useFailedCast()
  // Reached with "Comprova el teu vot" as a signed-in member who has no vote here: say so, instead of the plain page
  // (an anonymous census cannot tie a code to a member, and a failed cast has its own sentence).
  const noVote = state.checkReceipt && facts.connected && !anonymous && !cast.failed
  return (
    <Centred
      kind='closed'
      kicker={organization ? <ScreenKicker>{organization}</ScreenKicker> : undefined}
      title={title}
      body={
        <>
          {end ? <LocalText>{t('voter.closed.sentence', { date: day(end), time: time(end) })}</LocalText> : null}{' '}
          {turnout ? <TurnoutLine turnout={turnout} /> : null}
        </>
      }
    >
      {cast.failed && (
        <Alert.Root status={cast.unknown ? 'warning' : 'error'} layout='ballot' mt='6' role='alert'>
          <Alert.Content>
            <Alert.Description>{cast.sentence}</Alert.Description>
          </Alert.Content>
        </Alert.Root>
      )}
      {cast.receipt && <ReceiptCard anonymous={anonymous} />}
      {noVote && (
        <Box role='status'>
          <ScreenHint>{t('voter.closed.no_vote_found')}</ScreenHint>
        </Box>
      )}
      <VoterActionBar
        primary={resultsAction}
        // An anonymous census verifies a code on the Explorer, so it is always offered (ruling R8); an unknown cast
        // is asked of the chain again, which only a sign-in reaches (`chain`).
        note={anonymous || !facts.connected || cast.unknown ? <CheckVoteAction chain={cast.unknown} /> : undefined}
      />
    </Centred>
  )
}

/** Board V4VoterWideMore 1: paused before the voter started; the page resumes by itself. */
export const PausedScreen = () => {
  const { t } = useTranslation()
  const { election } = useVoterFlow()
  const { title, day, time } = useVoteTexts()
  const end = resolveEndDate(election)
  return (
    <Centred
      kind='paused'
      headingMt='2.5'
      kicker={
        <Status.Root size='ballot' tone='warning'>
          <Status.Indicator />
          {t('voter.status.paused')}
        </Status.Root>
      }
      title={title}
      body={t('voter.paused.body')}
    >
      <NoticeCard title={t('voter.paused.card_title')}>
        {end ? <LocalText>{t('voter.paused.card_body', { date: day(end), time: time(end) })}</LocalText> : null}
      </NoticeCard>
    </Centred>
  )
}

/** Board V4VoterWideMore 3: nothing to do. */
export const CanceledScreen = () => {
  const { t } = useTranslation()
  const { title } = useVoteTexts()
  return (
    <Centred
      kind='canceled'
      headingMt='2.5'
      kicker={
        <Status.Root size='ballot' tone='danger'>
          <Status.Indicator />
          {t('voter.status.canceled')}
        </Status.Root>
      }
      title={title}
      body={t('voter.canceled.body')}
    >
      <NoticeCard title={t('voter.canceled.card_title')}>{t('voter.canceled.card_body')}</NoticeCard>
    </Centred>
  )
}

/** Board V4VoterWideMore 4: identified, not in this census. A different case from a failed match. */
export const NotEligibleScreen = () => {
  const { t } = useTranslation()
  const { signOut } = useVoterFlow()
  const { title, organization } = useVoteTexts()
  return (
    <Centred
      kind='notEligible'
      kicker={<ScreenKicker>{title}</ScreenKicker>}
      title={t('voter.not_eligible.title')}
      body={t('voter.not_eligible.body')}
    >
      <NoticeCard title={t('voter.not_eligible.card_title')}>
        {t('voter.not_eligible.card_body', { organization })}
      </NoticeCard>
      <VoterActionBar
        secondary={
          <Button variant='outline' size='ballot' onClick={signOut}>
            {t('voter.sign_out')}
          </Button>
        }
      />
    </Centred>
  )
}

/**
 * Board V4VoterWideLive 5 (the cast time is omitted: nothing feeds it), once the vote is over: each question with the
 * receipt code the SDK recovered (spec D1), or why there are none (an anonymous census in another tab, a vote signed but not confirmable from here). A vote the chain
 * does not hold (`unconfirmed`) gets no success mark and no "Ja has votat" (gate F3): the vote's title, the codes of
 * what did land, and the SDK's sentence about what did not.
 */
export const AlreadyVotedScreen = () => {
  const { t } = useTranslation()
  const localize = useReactComponentsLocalize()
  const { election, voteIds, anonymous, statuses, verifyReceipt } = useVoterFlow()
  const resultsAction = useShowResultsAction()
  const { title } = useVoteTexts()
  const hasCodes = election.questions.some((question) => voteIds[question.id])
  const hasExplorer = hasExplorerFor(election.chainId)
  // `unconfirmed` wins over `signed`: a vote the chain does not hold is said as such, whatever else is signed.
  const locked = statuses.includes('unconfirmed') ? 'unconfirmed' : statuses.includes('signed') ? 'signed' : undefined
  // Board V4VoterWideMore 13: an anonymous vote the platform authorised but cannot show from here (another tab or
  // device, or after the end). It says only what it knows: no success mark, no "Ja has votat".
  if (anonymous && !hasCodes && locked === 'signed') {
    return (
      <Centred
        kind='alreadyVoted'
        title={t('voter.voted.anonymous_title')}
        body={t('voter.voted.anonymous_help')}
        privateContent
      >
        <Card.Root variant='ballot' mt='6'>
          <Card.Body gap='2.5' py='4'>
            <Box>
              <Card.Title>{t('voter.receipt.card_title')}</Card.Title>
              <Card.Description textStyle='body' color='fg.subtle' mt='0.5'>
                {t(hasExplorer ? 'voter.voted.anonymous_card_note' : 'voter.voted.anonymous_card_note_no_explorer')}
              </Card.Description>
            </Box>
            {hasExplorer ? (
              <Box>
                {/* testId: an InlineAction has no structural handle; the unit tests and the UI snapshot click it. */}
                <InlineAction onClick={() => verifyReceipt(true)} testId='voter-verify-receipt'>
                  {t('voter.verify.title')}
                </InlineAction>
              </Box>
            ) : null}
          </Card.Body>
        </Card.Root>
        <VoterActionBar primary={resultsAction} />
      </Centred>
    )
  }
  const lost = locked === 'unconfirmed'
  return (
    <Centred
      kind='alreadyVoted'
      lead={lost ? undefined : <SuccessDisc />}
      headingMt={lost ? undefined : '5'}
      title={lost ? title : t('voter.voted.title')}
      body={lost ? undefined : t('voter.voted.body')}
      privateContent
    >
      {hasCodes ? <VotedQuestions castOnly /> : null}
      {locked ? (
        <NoticeCard
          title={locked === 'signed' ? localize('vote.disabled.signed') : localize('vote.disabled.unconfirmed')}
        />
      ) : !hasCodes && anonymous ? (
        <NoticeCard title={t('aside.anonymous_receipt_gone')} />
      ) : null}
      <VoterActionBar primary={resultsAction} />
    </Centred>
  )
}
