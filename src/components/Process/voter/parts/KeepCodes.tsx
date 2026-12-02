import { Alert } from '@chakra-ui/react'
import { Trans } from 'react-i18next'
import { ReceiptCard } from './ReceiptCard'

/**
 * The anonymous census's code to keep now: the warning and the receipt card (V4VoterWideMore 12, plan Q9). Shared by
 * the room frames and the review, where a cast held open shows the codes it already landed.
 */
export const KeepCodes = () => (
  <>
    <Alert.Root status='warning' layout='ballot' mt='5' role='status'>
      <Alert.Content>
        <Alert.Description>
          <Trans i18nKey='voter.receipt.anonymous_warning' components={{ strong: <strong /> }} />
        </Alert.Description>
      </Alert.Content>
    </Alert.Root>
    <ReceiptCard anonymous />
  </>
)
