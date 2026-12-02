import { Alert } from '@chakra-ui/react'
import { useReactComponentsLocalize } from '@vocdoni/react-components'
import { useVoterFlow } from '../flow-context'
import { readsClosed } from '../voter-flow'

/**
 * The answers a cast left out, one line each, in the SDK's words: the question closed, or cannot be voted right now.
 * Without it a partly dropped cast reads as a plain success, and the voter never learns their answer was not counted.
 */
export const DroppedAnswersNotice = () => {
  const localize = useReactComponentsLocalize()
  const { dropped } = useVoterFlow()
  if (!dropped.length) return null
  return (
    <Alert.Root status='warning' layout='ballot' mb='5' role='status'>
      <Alert.Content>
        {dropped.map(({ index, reason }) => (
          <Alert.Description key={index}>
            {localize(
              readsClosed({ reason }) ? 'errors.vote_dropped_question' : 'errors.vote_dropped_question_not_votable',
              { number: index + 1 }
            )}
          </Alert.Description>
        ))}
      </Alert.Content>
    </Alert.Root>
  )
}
