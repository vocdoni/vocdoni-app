import { Button, HStack } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { useVoterFlow } from '../flow-context'
import { isRoomEligible } from '../voter-flow'

/**
 * "Previous question" and "Next question" on a vote that shows every question one per screen, over the questions this
 * voter may vote: the way to browse them on every width (the rail links only from `lg`).
 */
export const RoomBrowse = () => {
  const { t } = useTranslation()
  const { facts, screen, readQuestion } = useVoterFlow()
  if (!facts.browsable || !facts.room) return null
  const votable = facts.room.questions.flatMap((question, index) => (isRoomEligible(question) ? [index] : []))
  const current = 'index' in screen && screen.index !== undefined ? screen.index : -1
  const previous = votable.filter((index) => index < current).pop()
  const next = votable.find((index) => index > current)
  return (
    <HStack justify='space-between' mt='6'>
      {previous !== undefined ? (
        <Button variant='outline' size='ballot' onClick={() => readQuestion(previous)}>
          {t('voter.room.read_prev')}
        </Button>
      ) : (
        <span />
      )}
      {next !== undefined && (
        <Button variant='outline' size='ballot' onClick={() => readQuestion(next)}>
          {t('voter.room.read_next')}
        </Button>
      )}
    </HStack>
  )
}
