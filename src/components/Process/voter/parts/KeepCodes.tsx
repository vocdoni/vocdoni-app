import { Alert, Card } from '@chakra-ui/react'
import { Trans } from 'react-i18next'
import { useVoterFlow } from '../flow-context'
import { ReceiptActions, ReceiptCard, receiptEntriesOf } from './ReceiptCard'

/**
 * The anonymous census's code to keep now: the warning and the receipt card (V4VoterWideMore 12, plan Q9). Shared by
 * the room frames and the review, where a cast held open shows the codes it already landed. `actionsOnly`: each code
 * is already shown with its question, so only copy and download are added.
 */
export const KeepCodes = ({ actionsOnly = false }: { actionsOnly?: boolean }) => {
  const { election, voteIds } = useVoterFlow()
  return (
    <>
      <Alert.Root status='warning' layout='ballot' mt='5' role='status'>
        <Alert.Content>
          <Alert.Description>
            <Trans i18nKey='voter.receipt.anonymous_warning' components={{ strong: <strong /> }} />
          </Alert.Description>
        </Alert.Content>
      </Alert.Root>
      {actionsOnly ? (
        <Card.Root variant='ballot' mt='4' className='ph-no-capture'>
          <ReceiptActions entries={receiptEntriesOf(election, voteIds)} />
        </Card.Root>
      ) : (
        <ReceiptCard anonymous />
      )}
    </>
  )
}
