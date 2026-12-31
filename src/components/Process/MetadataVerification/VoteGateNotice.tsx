import { Alert, Button, Flex, Spinner, Text } from '@chakra-ui/react'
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
  const context = useMetadataVerificationContext()

  if (gate === 'allowed') return null

  if (gate === 'pending') {
    return (
      <Flex alignItems='center' gap='2' mt='6' textStyle='ballot-hint' color='fg.muted' role='status'>
        <Spinner size='xs' />
        <Text>{t('process.vote_gate.pending', { defaultValue: 'Checking the ballot content before you vote…' })}</Text>
      </Flex>
    )
  }

  if (gate === 'unverified') {
    return (
      <Alert.Root status='warning' layout='ballot' mt='6' role='alert'>
        <Alert.Content>
          <Alert.Description>
            {t('process.vote_gate.unverified', {
              defaultValue:
                "The ballot content could not be checked, so the vote can't be cast yet. Check your connection and try again.",
            })}
          </Alert.Description>
          <Button
            size='xs'
            variant='outline'
            alignSelf='start'
            mt='2'
            loading={context?.checking}
            onClick={context?.retry}
          >
            {t('process.vote_gate.retry', { defaultValue: 'Try again' })}
          </Button>
        </Alert.Content>
      </Alert.Root>
    )
  }

  if (gate === 'uncheckable') {
    return (
      <Alert.Root status='error' layout='ballot' mt='6' role='alert'>
        <Alert.Content>
          <Alert.Description>
            {t('process.vote_gate.uncheckable', {
              defaultValue:
                "Part of the ballot content can't be checked in the browser, so the vote can't be cast. Contact the organizer.",
            })}
          </Alert.Description>
        </Alert.Content>
      </Alert.Root>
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
