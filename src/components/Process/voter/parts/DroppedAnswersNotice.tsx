import { Alert } from '@chakra-ui/react'
import { useReactComponentsLocalize } from '@vocdoni/react-components'
import { useVoterFlow } from '../flow-context'

// react-components' `CLOSED_REASONS`, which the package does not export.
const CLOSED_REASONS = ['closed', 'canceled']

/**
 * The answers a cast left out, one line each, in the SDK's words: the question closed, or cannot be voted right now.
 * Without it a partly dropped cast reads as a plain success, and the voter never learns their answer was not counted.
 */
export const DroppedAnswersNotice = () => {
  const localize = useReactComponentsLocalize()
  const { dropped } = useVoterFlow()
  if (!dropped.length) return null
  return (
    <Alert.Root status='warning' layout='ballot' mt='5' role='status'>
      <Alert.Content>
        {dropped.map(({ index, reason }) => (
          <Alert.Description key={index}>
            {localize(
              reason !== undefined && CLOSED_REASONS.includes(reason)
                ? 'errors.vote_dropped_question'
                : 'errors.vote_dropped_question_not_votable',
              { number: index + 1 }
            )}
          </Alert.Description>
        ))}
      </Alert.Content>
    </Alert.Root>
  )
}
