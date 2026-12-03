import { Alert, Button } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { useVoterFlow } from '../flow-context'
import { QuestionReadOnly } from '../parts/QuestionReadOnly'
import { VoterScreenFrame } from '../parts/ScreenParts'
import { roomGroup } from '../voter-flow'

/**
 * One question read-only (`roomRead`), browsed to on a vote that shows every question one per screen. A question that
 * opens meanwhile does not move the voter: a notice says so and links to its ballot.
 */
export const RoomReadScreen = ({ index }: { index: number }) => {
  const { t } = useTranslation()
  const { facts, readQuestion } = useVoterFlow()
  const group = roomGroup(facts.room?.questions ?? [])
  return (
    <VoterScreenFrame kind='roomRead' privateContent>
      {group.length > 0 && (
        <Alert.Root status='info' layout='ballot' mb='6' role='status'>
          <Alert.Content>
            <Alert.Description>
              {group.length > 1 ? t('voter.room.open_title_set') : t('voter.room.open_title')}{' '}
              <Button variant='text-action' onClick={() => readQuestion(group[0])}>
                {group.length > 1
                  ? t('voter.room.vote_question_set')
                  : t('voter.room.vote_question', { number: group[0] + 1 })}
              </Button>
            </Alert.Description>
          </Alert.Content>
        </Alert.Root>
      )}
      <QuestionReadOnly index={index} heading />
    </VoterScreenFrame>
  )
}
