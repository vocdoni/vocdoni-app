import { Alert, Button } from '@chakra-ui/react'
import type { VotingProcessResponse } from '@vocdoni/api-types'
import { useTranslation } from 'react-i18next'
import { useMetadataEditErrorMessage, type MetadataEditOutcome } from '~queries/process-metadata'
import { ClockIcon } from '~theme/icons'

type BallotEditBannerProps = {
  election: VotingProcessResponse
  pending: boolean
  /** How many fields the save carries. */
  changes: number
  outcome?: MetadataEditOutcome
  onRetry: () => void
}

/** Where a saved edit stands: saving (voters still read the old texts), saved, or what failed and a retry. */
export const BallotEditBanner = ({ election, pending, changes, outcome, onRetry }: BallotEditBannerProps) => {
  const { t, i18n } = useTranslation()
  const errorMessage = useMetadataEditErrorMessage()

  if (pending)
    return (
      <Alert.Root status='info' layout='compact' role='status' data-edit-state='saving'>
        <Alert.Indicator>
          <ClockIcon />
        </Alert.Indicator>
        <Alert.Description>
          {t('votes.edit_content.saving', {
            defaultValue_one:
              'Saving {{count, number}} change. It can take a few minutes; meanwhile voters see the previous texts.',
            defaultValue_other:
              'Saving {{count, number}} changes. It can take a few minutes; meanwhile voters see the previous texts.',
            count: changes,
          })}
        </Alert.Description>
      </Alert.Root>
    )
  if (!outcome) return null
  if (outcome.ok)
    return (
      <Alert.Root status='success' layout='compact' role='status' data-edit-state='saved'>
        <Alert.Indicator />
        <Alert.Description>
          {outcome.changed
            ? t('votes.edit_content.saved', { defaultValue: 'Changes saved. Voters now see the new texts.' })
            : t('votes.edit_content.unchanged', { defaultValue: 'Nothing to save: the texts were already like this.' })}
        </Alert.Description>
      </Alert.Root>
    )

  const failure = outcome as Extract<MetadataEditOutcome, { ok: false }>
  const numbers = (failure.failedQuestionIds ?? [])
    .map((id) => election.questions.findIndex((question) => question.id === id) + 1)
    .filter((number) => number > 0)
  const message =
    failure.kind === 'partial' && numbers.length
      ? t('votes.edit_content.error.partial_questions', {
          defaultValue_one: 'The changes of question {{numbers}} could not be saved.',
          defaultValue_other: 'The changes of questions {{numbers}} could not be saved.',
          count: numbers.length,
          numbers: new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format(numbers.map(String)),
        })
      : errorMessage(failure.kind, failure.imageUrl)
  return (
    <Alert.Root status={failure.kind === 'timeout' ? 'warning' : 'error'} layout='compact' role='alert'>
      <Alert.Indicator />
      <Alert.Description flex='1'>{message}</Alert.Description>
      {failure.retryable && (
        <Button size='sm' variant='outline' onClick={onRetry}>
          {t('votes.edit_content.retry', { defaultValue: 'Try again' })}
        </Button>
      )}
    </Alert.Root>
  )
}
