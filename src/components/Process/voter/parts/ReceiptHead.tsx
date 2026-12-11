import { useReactComponentsLocalize } from '@vocdoni/react-components'
import { useTranslation } from 'react-i18next'
import { useVoterFlow } from '../flow-context'
import { hasExplorerFor } from '../receipt'
import { InlineAction, NoticeCard } from './ScreenParts'

/** What the voter's votes add up to, for the head of a screen that lists them with their receipts. */
export const useReceiptState = () => {
  const { election, voteIds, anonymous, statuses, chain, facts } = useVoterFlow()
  const recorded = chain.filter((record) => record === 'recorded').length
  const hasCodes = election.questions.some((question) => voteIds[question.id])
  // The SDK rebuilds its statuses from a fresh check at each cast, and a check may lag: a question recorded on chain
  // is never read as signed or unconfirmed.
  const unrecorded = statuses.filter((_, index) => chain[index] !== 'recorded')
  const lost =
    unrecorded.includes('unconfirmed') || !!facts.room?.questions.some((question) => question.cast === 'lost')
  // `unconfirmed` wins over `signed`: a vote the chain does not hold is said as such, whatever else is signed.
  const locked: 'unconfirmed' | 'signed' | undefined = lost
    ? 'unconfirmed'
    : unrecorded.includes('signed')
      ? 'signed'
      : undefined
  const keepCodes = anonymous && hasCodes
  // An anonymous vote this device cannot show, or a vote the chain does not hold, gets no success mark and no "You
  // have already voted".
  const unseen = anonymous && !hasCodes && locked === 'signed'
  return { recorded, hasCodes, lost, locked, keepCodes, unseen }
}

/** Once, under the head: a vote the chain does not hold, or one authorised elsewhere, in the SDK's words. */
export const LockedVoteNotice = ({ locked }: { locked: 'unconfirmed' | 'signed' | undefined }) => {
  const { t } = useTranslation()
  const localize = useReactComponentsLocalize()
  const { election, anonymous, verifyReceipt } = useVoterFlow()
  if (!locked) return null
  return (
    <NoticeCard title={locked === 'signed' ? localize('vote.disabled.signed') : localize('vote.disabled.unconfirmed')}>
      {/* An anonymous vote authorised elsewhere: its code is checked on the Explorer, from the code kept. */}
      {locked === 'signed' && anonymous && hasExplorerFor(election.chainId) ? (
        <InlineAction onClick={() => verifyReceipt(true)} testId='voter-verify-receipt'>
          {t('voter.verify.title')}
        </InlineAction>
      ) : null}
    </NoticeCard>
  )
}
