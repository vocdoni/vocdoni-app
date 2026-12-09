import { Alert, Box, Button } from '@chakra-ui/react'
import { useReactComponentsLocalize } from '@vocdoni/react-components'
import { Trans, useTranslation } from 'react-i18next'
import { SuccessDisc } from '~components/ui/SuccessDisc'
import { useVoterFlow } from '../flow-context'
import { textOf } from '../format'
import { InlineAction, NoticeCard, ScreenHeading, ScreenHelp, VoterScreenFrame } from '../parts/ScreenParts'
import { useShowResultsAction } from '../parts/ShowResultsButton'
import { VotedQuestions } from '../parts/VotedQuestions'
import { VoterActionBar } from '../parts/VoterActionBar'
import { PausedNotice } from '../parts/PausedNotice'
import { hasExplorerFor } from '../receipt'
import { questionBefore, SUMMARY } from '../voter-flow'

/**
 * A together vote with nothing left to cast while it runs: a head, then the questions themselves read-only, each with
 * its own state, vote and receipt. The head thanks the voter for a cast this session just landed; with a vote the
 * chain does not hold it drops the success mark and says so once. `summary`: the walk's summary, which offers no
 * results, thanks only after a cast, and goes back to the walk's last question.
 */
export const VotedScreen = ({ summary = false }: { summary?: boolean }) => {
  const { t } = useTranslation()
  const localize = useReactComponentsLocalize()
  const { election, voteIds, anonymous, moved, statuses, chain, facts, state, casting, verifyReceipt, goTo } =
    useVoterFlow()
  const resultsAction = useShowResultsAction()
  const last = summary ? questionBefore(facts.room?.questions ?? [], SUMMARY) : undefined
  const recorded = chain.filter((record) => record === 'recorded').length
  const hasCodes = election.questions.some((question) => voteIds[question.id])
  const lost = statuses.includes('unconfirmed') || !!facts.room?.questions.some((question) => question.cast === 'lost')
  // `unconfirmed` wins over `signed`: a vote the chain does not hold is said as such, whatever else is signed.
  const locked = lost ? 'unconfirmed' : statuses.includes('signed') ? 'signed' : undefined
  const keepCodes = anonymous && hasCodes
  // As on the already-voted screen (board V4VoterWideMore 13, gate F3): an anonymous vote this device cannot show,
  // or a vote the chain does not hold, gets no success mark and no "You have already voted".
  const unseen = anonymous && !hasCodes && locked === 'signed'
  const sure = !lost && !unseen && (!summary || state.castDone)
  const heading = unseen
    ? t('voter.voted.anonymous_title')
    : lost
      ? textOf(election.title as Parameters<typeof textOf>[0])
      : state.castDone
        ? t('voter.receipt.title')
        : summary
          ? textOf(election.title as Parameters<typeof textOf>[0])
          : t('voter.voted.title')

  return (
    <VoterScreenFrame kind={summary ? 'summary' : 'voted'} privateContent>
      {summary && facts.wholePause && <PausedNotice />}
      {/* data-testid: the e2e cast helper waits for this, as it did for the receipt screen. */}
      <Box data-testid='vote-receipt'>
        {sure && <SuccessDisc />}
        <ScreenHeading focus={moved} mt={sure ? '5' : undefined}>
          {heading}
        </ScreenHeading>
        {state.castDone && sure && (
          <ScreenHelp>
            {keepCodes
              ? t('voter.receipt.help_anonymous', { count: recorded })
              : t('voter.receipt.help', { count: recorded })}
          </ScreenHelp>
        )}
        {/* What a code is for: each question's own code card has no room to say it. */}
        {!keepCodes && hasCodes && <ScreenHelp>{t('voter.receipt.card_note', { count: recorded })}</ScreenHelp>}
        {locked && (
          <NoticeCard
            title={locked === 'signed' ? localize('vote.disabled.signed') : localize('vote.disabled.unconfirmed')}
          >
            {/* An anonymous vote authorised elsewhere: its code is checked on the Explorer, from the code kept. */}
            {locked === 'signed' && anonymous && hasExplorerFor(election.chainId) ? (
              <InlineAction onClick={() => verifyReceipt(true)} testId='voter-verify-receipt'>
                {t('voter.verify.title')}
              </InlineAction>
            ) : null}
          </NoticeCard>
        )}
        {keepCodes && (
          <Alert.Root status='warning' layout='ballot' mt='5' role='status'>
            <Alert.Content>
              <Alert.Description>
                <Trans i18nKey='voter.receipt.anonymous_warning' components={{ strong: <strong /> }} />
              </Alert.Description>
            </Alert.Content>
          </Alert.Root>
        )}
        <VotedQuestions />
      </Box>
      {summary ? (
        last !== undefined && (
          <VoterActionBar
            secondary={
              <Button
                variant='outline'
                size='ballot'
                disabled={casting}
                onClick={() => goTo({ name: 'question', index: last })}
              >
                {t('voter.room.read_prev')}
              </Button>
            }
          />
        )
      ) : (
        <VoterActionBar primary={resultsAction} />
      )}
    </VoterScreenFrame>
  )
}
