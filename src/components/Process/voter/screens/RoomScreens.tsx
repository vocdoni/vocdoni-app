import { Button, Card, Status } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { useVoterFlow } from '../flow-context'
import { textOf } from '../format'
import { ScreenHeading, ScreenHelp, ScreenKicker, VoterScreenFrame } from '../parts/ScreenParts'
import { VoterActionBar } from '../parts/VoterActionBar'

// A together vote's open set once the voter left it: with "Back" (`roomOpen`) or skipped (`roomSkipped`). Each follows
// the process read the page polls.

/** The open set the voter left with "Back": every question of it in its card, and "Vote now" back to it. */
export const RoomOpenScreen = ({ index }: { index: number }) => {
  const { t } = useTranslation()
  const { election, moved, resume, form } = useVoterFlow()
  const shown = form ?? [index]
  return (
    <VoterScreenFrame kind='roomOpen'>
      <ScreenKicker>{t('voter.room.kicker_set')}</ScreenKicker>
      <ScreenHeading focus={moved}>{t('voter.room.open_title_set')}</ScreenHeading>
      {shown.map((shownIndex) => (
        <Card.Root key={shownIndex} variant='ballot-feature' mt='6'>
          <Status.Root size='ballot' tone='success'>
            <Status.Indicator />
            {t('voter.room.open_label', { number: shownIndex + 1 })}
          </Status.Root>
          <Card.Title textStyle='ballot-open-title' mt='1.5'>
            {textOf(election.questions[shownIndex].title as Parameters<typeof textOf>[0])}
          </Card.Title>
        </Card.Root>
      ))}
      <VoterActionBar
        primary={
          <Button size='ballot' onClick={() => resume(index)}>
            {t('voter.room.vote_now')}
          </Button>
        }
      />
    </VoterScreenFrame>
  )
}

/** The open set skipped: nothing was sent, and the voter can still vote it while it stays open. */
export const RoomSkippedScreen = ({ index }: { index: number }) => {
  const { t } = useTranslation()
  const { moved, resume } = useVoterFlow()
  return (
    <VoterScreenFrame kind='roomSkipped'>
      <ScreenKicker wide>{t('voter.room.open_label_set')}</ScreenKicker>
      <ScreenHeading focus={moved} mt={{ base: '0', lg: '2' }}>
        {t('voter.room.skipped_title_set')}
      </ScreenHeading>
      <ScreenHelp>{t('voter.room.skipped_help_set')}</ScreenHelp>
      {/* In the column at every width, not in the action bar. */}
      <Button variant='outline' size='ballot' mt='6' alignSelf='flex-start' onClick={() => resume(index)}>
        {t('voter.room.vote_question_set')}
      </Button>
    </VoterScreenFrame>
  )
}
