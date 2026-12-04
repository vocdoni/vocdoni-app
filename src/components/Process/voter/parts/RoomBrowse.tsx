import { Button, HStack } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { useVoterFlow } from '../flow-context'
import { isRoomVisible } from '../voter-flow'

/**
 * "Previous question" and "Next question" on a vote that shows every question one per screen, or on the voted view one
 * per screen, over the questions visible to this voter (spec D4): the way to browse them on every width (the rail links from `lg`).
 */
export const RoomBrowse = () => {
  const { t } = useTranslation()
  const { facts, screen, readQuestion } = useVoterFlow()
  const browsing = screen.kind === 'voted' ? screen.index !== undefined : facts.browsable
  if (!browsing || !facts.room) return null
  const visible = facts.room.questions.flatMap((question, index) =>
    isRoomVisible(question, facts.showAll) ? [index] : []
  )
  const current = 'index' in screen && screen.index !== undefined ? screen.index : -1
  const previous = visible.filter((index) => index < current).pop()
  const next = visible.find((index) => index > current)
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
