import { Alert, Button, Text } from '@chakra-ui/react'
import { useReactComponentsLocalize } from '@vocdoni/react-components'
import { Trans, useTranslation } from 'react-i18next'
import { BallotUpdatedNotice, useBallotUpdate } from '~components/Process/BallotUpdate'
import { useVoterFlow } from '../flow-context'
import { BallotAside } from './BallotAside'
import { RoomCastNotice } from './RoomCastNotice'
import { ScreenHint } from './ScreenParts'
import { useCastArm } from './useCastArm'

/**
 * The cast of a question-by-question ballot (its cast label, or the retry label after a failure): off, and described by
 * `describedBy`, until the ballot is `ready` and armed; then primary, running `onCast`.
 */
export const RoomCastButton = ({
  ready,
  failed,
  describedBy,
  onCast,
}: {
  ready: boolean
  failed: boolean
  describedBy?: string
  onCast: () => void
}) => {
  const { t } = useTranslation()
  const { facts, casting } = useVoterFlow()
  const armed = useCastArm()
  const castLabel = failed ? t('voter.review.retry') : t('voter.review.cast')
  // Until the button is armed it shows the unavailable look too, so an answered ballot goes from off to primary and
  // never through a third grey.
  return ready && armed ? (
    // data-testid: the cast step e2e waits on, as on review.
    <Button
      size='ballot'
      data-testid='voter-cast'
      disabled={casting || facts.voting}
      loading={casting}
      onClick={onCast}
    >
      {castLabel}
    </Button>
  ) : (
    <Button variant='off' size='ballot' aria-disabled aria-describedby={describedBy} data-testid='voter-cast'>
      {castLabel}
    </Button>
  )
}

/** The note under the cast: why it waits, what a weighted vote counts, or that the vote is final. */
export const RoomCastNote = ({ id, paused }: { id: string; paused: boolean }) => {
  const { t } = useTranslation()
  const { weight, weighted } = useVoterFlow()
  return (
    <span id={id}>
      {paused
        ? t('voter.status.paused')
        : weighted && weight !== null
          ? t('voter.room.note_weighted', { weight })
          : t('voter.review.note')}
    </span>
  )
}

/**
 * A failed cast of the ballot: an unknown outcome as a warning, a stale ballot as "The ballot has been updated" (the
 * reloaded questions are on screen), anything else as the SDK's error sentence.
 */
export const RoomCastError = ({ failed }: { failed: boolean }) => {
  const localize = useReactComponentsLocalize()
  const { state } = useVoterFlow()
  const ballotUpdated = !!useBallotUpdate()?.updated
  if (!failed) return null
  if (state.castUnconfirmed) return <RoomCastNotice kind='unknown' />
  if (ballotUpdated) return <BallotUpdatedNotice />
  return (
    <Alert.Root status='error' layout='ballot' mt='6' role='alert'>
      <Alert.Content>
        <Alert.Description>{state.castError || localize('errors.vote_failed_unknown')}</Alert.Description>
      </Alert.Content>
    </Alert.Root>
  )
}

/** What the ballot will send, named in its answer. Nothing when no answer is shown. */
export const WillVoteHint = ({ answer }: { answer: string }) => {
  if (!answer) return null
  return (
    <ScreenHint>
      <Trans
        i18nKey='voter.room.will_vote'
        values={{ answer }}
        components={{ answer: <Text as='strong' color='fg' fontWeight='semibold' /> }}
      />
    </ScreenHint>
  )
}

/** "No votar aquesta pregunta" (or the set's), set apart under the ballot: it casts nothing. */
export const RoomSkipAside = ({ label, onSkip }: { label: string; onSkip: () => void }) => (
  <BallotAside>
    <Button variant='text-action' onClick={onSkip}>
      {label}
    </Button>
  </BallotAside>
)
