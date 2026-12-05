import { Alert, Flex, Spinner, Text } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { useMetadataVerificationContext } from './context'

/** The vote gate from the ballot verification; `allowed` outside a provider. */
export const useVoteGate = () => useMetadataVerificationContext()?.gate ?? 'allowed'

/**
 * Why the vote cannot be cast yet. The chain cannot tell what the voter was shown, so a ballot
 * that does not match what the organizer committed is refused here, and the vote waits while the
 * check runs rather than going out unverified.
 */
export const VoteGateNotice = () => {
  const { t } = useTranslation()
  const gate = useVoteGate()

  if (gate === 'allowed') return null

  if (gate === 'pending') {
    return (
      <Flex alignItems='center' gap='2' mt='6' textStyle='ballot-hint' color='fg.muted' role='status'>
        <Spinner size='xs' />
        <Text>{t('process.vote_gate.pending', { defaultValue: 'Checking the ballot content before you vote…' })}</Text>
      </Flex>
    )
  }

  return (
    <Alert.Root status='error' layout='ballot' mt='6' role='alert'>
      <Alert.Content>
        <Alert.Description>
          {t('process.vote_gate.blocked', {
            defaultValue:
              "The ballot content doesn't match what the organizer committed, so the vote can't be cast. Try again later or contact the organizer.",
          })}
        </Alert.Description>
      </Alert.Content>
    </Alert.Root>
  )
}
