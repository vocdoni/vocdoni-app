import { Alert, Button } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { useVoterFlow } from '../flow-context'
import { QuestionReadOnly } from '../parts/QuestionReadOnly'
import { VoterScreenFrame } from '../parts/ScreenParts'
import { VoterActionBar } from '../parts/VoterActionBar'
import { roomGroup } from '../voter-flow'

/**
 * One question read-only (`roomRead`), browsed to on a vote that shows questions one per screen. A question that opens
 * meanwhile does not move the voter: a notice says so, and the action bar's button goes to its ballot (spec D7 a).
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
              {group.length > 1 ? t('voter.room.open_title_set') : t('voter.room.open_title')}
            </Alert.Description>
          </Alert.Content>
        </Alert.Root>
      )}
      <QuestionReadOnly index={index} heading />
      {group.length > 0 && (
        <VoterActionBar
          primary={
            <Button size='ballot' onClick={() => readQuestion(group[0])}>
              {group.length > 1
                ? t('voter.room.vote_open_questions')
                : t('voter.room.vote_question', { number: group[0] + 1 })}
            </Button>
          }
        />
      )}
    </VoterScreenFrame>
  )
}
