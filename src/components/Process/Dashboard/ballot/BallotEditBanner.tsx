import { Button } from '@chakra-ui/react'
import type { VotingProcessResponse } from '@vocdoni/api-types'
import { useTranslation } from 'react-i18next'
import { useMetadataEditErrorMessage, type MetadataEditOutcome } from '~queries/process-metadata'
import { CheckIcon, ClockIcon, WarningIcon } from '~theme/icons'
import { BallotNotice } from './BallotNotice'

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
      <BallotNotice icon={<ClockIcon />} data-edit-state='saving'>
        {t('votes.edit_content.saving', {
          defaultValue_one:
            'Saving {{count, number}} change. It can take a few minutes; meanwhile voters see the previous texts.',
          defaultValue_other:
            'Saving {{count, number}} changes. It can take a few minutes; meanwhile voters see the previous texts.',
          count: changes,
        })}
      </BallotNotice>
    )
  if (!outcome) return null
  if (outcome.ok)
    return (
      <BallotNotice status='success' icon={<CheckIcon />} data-edit-state='saved'>
        {outcome.changed
          ? t('votes.edit_content.saved', { defaultValue: 'Changes saved. Voters now see the new texts.' })
          : t('votes.edit_content.unchanged', { defaultValue: 'Nothing to save: the texts were already like this.' })}
      </BallotNotice>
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
    <BallotNotice
      status={failure.kind === 'timeout' ? 'warning' : 'error'}
      role='alert'
      icon={<WarningIcon />}
      action={
        failure.retryable && (
          <Button size='sm' variant='outline' w={{ base: 'full', md: 'auto' }} onClick={onRetry}>
            {t('votes.edit_content.retry', { defaultValue: 'Try again' })}
          </Button>
        )
      }
    >
      {message}
    </BallotNotice>
  )
}
