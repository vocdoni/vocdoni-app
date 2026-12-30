import { Alert, Box } from '@chakra-ui/react'
import { Trans, useTranslation } from 'react-i18next'
import { SuccessDisc } from '~components/ui/SuccessDisc'
import { useVoterFlow } from '../flow-context'
import { textOf } from '../format'
import { VotedChanges } from '../parts/BallotChangeNotice'
import { LockedVoteNotice, useReceiptState } from '../parts/ReceiptHead'
import { ScreenHeading, ScreenHelp, VoterScreenFrame } from '../parts/ScreenParts'
import { useShowResultsAction } from '../parts/ShowResultsButton'
import { VotedQuestions } from '../parts/VotedQuestions'
import { VoterActionBar } from '../parts/VoterActionBar'

/**
 * A together vote with nothing left to cast while it runs: a head, then the questions themselves read-only, each with
 * its own state, vote and receipt. The head thanks the voter for a cast this session just landed; with a vote the
 * chain does not hold it drops the success mark and says so once.
 */
export const VotedScreen = () => {
  const { t } = useTranslation()
  const { election, moved, state } = useVoterFlow()
  const resultsAction = useShowResultsAction()
  const { recorded, hasCodes, lost, locked, keepCodes, unseen } = useReceiptState()
  const sure = !lost && !unseen
  const heading = unseen
    ? t('voter.voted.anonymous_title')
    : lost
      ? textOf(election.title as Parameters<typeof textOf>[0])
      : state.castDone
        ? t('voter.receipt.title')
        : t('voter.voted.title')

  return (
    <VoterScreenFrame kind='voted' privateContent>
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
        <VotedChanges lost={lost} />
        <LockedVoteNotice locked={locked} />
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
      <VoterActionBar primary={resultsAction} />
    </VoterScreenFrame>
  )
}
