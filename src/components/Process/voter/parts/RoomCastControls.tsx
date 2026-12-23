import { Alert, Button, Text } from '@chakra-ui/react'
import { useReactComponentsLocalize } from '@vocdoni/react-components'
import { Trans, useTranslation } from 'react-i18next'
import { BallotUpdatedNotice, useBallotUpdate } from '~components/Process/BallotUpdate'
import { useVoterFlow } from '../flow-context'
import { RoomCastNotice } from './RoomCastNotice'
import { ScreenHint } from './ScreenParts'
import { useCastArm } from './useCastArm'

/**
 * The cast of a question-by-question ballot (its cast label, or the retry label after a failure): off until the ballot
 * is `ready` and armed; then primary, running `onCast`. Described by `describedBy` either way.
 */
export const RoomCastButton = ({
  ready,
  failed,
  describedBy,
  label,
  onCast,
}: {
  ready: boolean
  failed: boolean
  describedBy?: string
  /** The cast's words when it has not failed; the together cast's by default. */
  label?: string
  onCast: () => void
}) => {
  const { t } = useTranslation()
  const { facts, casting } = useVoterFlow()
  const armed = useCastArm()
  const castLabel = failed ? t('voter.review.retry') : (label ?? t('voter.review.cast'))
  // Until the button is armed it shows the unavailable look too, so an answered ballot goes from off to primary and
  // never through a third grey.
  return ready && armed ? (
    // data-testid: the cast step e2e waits on.
    <Button
      size='ballot'
      data-testid='voter-cast'
      aria-describedby={describedBy}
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

/** What the ballot will send, or (`sent`) what this session sent, named in its answer. Nothing when none is shown. */
export const WillVoteHint = ({ answer, sent = false }: { answer: string; sent?: boolean }) => {
  if (!answer) return null
  const components = { answer: <Text as='strong' color='fg' fontWeight='semibold' /> }
  return (
    <ScreenHint>
      {sent ? (
        <Trans i18nKey='voter.room.you_voted' values={{ answer }} components={components} />
      ) : (
        <Trans i18nKey='voter.room.will_vote' values={{ answer }} components={components} />
      )}
    </ScreenHint>
  )
}

/** Under a question left empty when the others are cast: it sends nothing and stays open. */
export const WillAbstainHint = () => {
  const { t } = useTranslation()
  return <ScreenHint>{t('voter.room.will_abstain')}</ScreenHint>
}
