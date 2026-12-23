import { Box, Button, Card, chakra, Icon, Link, useSlotRecipe } from '@chakra-ui/react'
import { isBeforeStart } from '@vocdoni/api-client'
import { useTranslation } from 'react-i18next'
import { useActions } from '~components/Actions/ActionsContext'
import { canEditPublishedContent } from '~queries/process-metadata'
import { ChevronRightIcon, EditIcon, LockIcon } from '~theme/icons'
import { canCancelVote, canceledAt } from '~utils/vote-state'
import type { SummaryModel } from '../summary/use-summary-model'
import { useCloneAsDraft } from '../use-clone-as-draft'
import { BallotEditHistory } from './BallotEditHistory'

type BallotStatusProps = {
  model: SummaryModel
  /** Opens the edit mode; without it the texts are shown as fixed. */
  onEdit?: () => void
  /** An edit is being saved: a new one waits for it. */
  editBusy?: boolean
}

/** Whether the texts of this vote can be corrected from Papereta now. */
export const ballotTextsEditable = (model: SummaryModel) =>
  model.state !== 'closed' && model.state !== 'canceled' && canEditPublishedContent(model.election)

/**
 * What can still change on a published ballot: its texts, while a question is open and the vote commits its metadata,
 * or nothing. The questions and options are always fixed; to change them, cancel the vote and duplicate it.
 */
export const BallotStatus = ({ model, onEdit, editBusy = false }: BallotStatusProps) => {
  const { t } = useTranslation()
  const { canManage } = useActions()
  const { cloneAsDraft, isCloning } = useCloneAsDraft()
  const styles = useSlotRecipe({ key: 'ballotPaper' })()
  const { election, state, now } = model
  // A draft can still be edited, so it is not locked.
  if (state === 'draft') return null

  // A canceled vote opened only if it was canceled after its start.
  const opened = !isBeforeStart(election.startDate, state === 'canceled' ? (canceledAt(election) ?? now) : now)
  const cancelable = canCancelVote(election, state)

  const editable = ballotTextsEditable(model)
  // The vote is still open but was published before its texts could change (no committed metadata hash).
  const legacy = !editable && state !== 'closed' && state !== 'canceled' && !!election.published
  const fixNote = cancelable
    ? t('votes.ballot.fix.cancel_and_duplicate', { defaultValue: 'Cancel the vote and duplicate it to correct it.' })
    : t('votes.ballot.fix.duplicate', { defaultValue: 'Duplicate it to correct it in a new vote.' })

  return (
    <Card.Root
      variant='frame'
      as='section'
      aria-label={t('votes.ballot.status_label', { defaultValue: 'Ballot status' })}
    >
      {editable ? (
        <Card.Body flexDirection='row' alignItems='flex-start' gap='3' py={{ base: '3.5', lg: '4' }}>
          <Box css={styles.tile} aria-hidden>
            <Icon as={EditIcon} boxSize='icon.chevron' />
          </Box>
          <Box css={styles.statement} flex='1'>
            <chakra.p css={styles.statementTitle}>
              {canManage
                ? t('votes.ballot.editable.title', { defaultValue: 'You can correct the texts' })
                : t('votes.ballot.editable.no_rights_title', { defaultValue: 'You cannot correct the texts' })}
            </chakra.p>
            <chakra.p css={styles.statementText}>
              {canManage
                ? t('votes.ballot.editable.text', {
                    defaultValue: 'The questions, the options and how they are voted stay fixed.',
                  })
                : t('votes.ballot.editable.no_rights_text', {
                    defaultValue: 'Only those who manage the vote can do it.',
                  })}
            </chakra.p>
            {canManage && onEdit && (
              <Button size='sm' mt='3' disabled={editBusy} onClick={onEdit}>
                {t('votes.ballot.editable.edit', { defaultValue: 'Edit the texts' })}
              </Button>
            )}
          </Box>
        </Card.Body>
      ) : (
        <Card.Body flexDirection='row' alignItems='flex-start' gap='3' py={{ base: '3.5', lg: '4' }}>
          <Box css={styles.tile} aria-hidden>
            <Icon as={LockIcon} boxSize='icon.chevron' />
          </Box>
          <Box css={styles.statement}>
            <chakra.p css={styles.statementTitle}>
              {legacy
                ? t('votes.ballot.not_editable.title', { defaultValue: 'This vote does not allow text changes' })
                : t('votes.ballot.locked.title', { defaultValue: 'The ballot can no longer be changed' })}
            </chakra.p>
            <chakra.p css={styles.statementText}>
              {opened
                ? t('votes.ballot.locked.opened', {
                    defaultValue:
                      'Since the vote opened, the questions and the options are fixed. Everyone votes on the same text.',
                  })
                : t('votes.ballot.locked.published', {
                    defaultValue:
                      'Since the vote was published, the questions and the options are fixed. Everyone will vote on the same text.',
                  })}
            </chakra.p>
          </Box>
        </Card.Body>
      )}
      {canManage && (
        <Card.Body
          flexDirection='row'
          alignItems='center'
          gap='3'
          minH={{ base: '14', lg: 'auto' }}
          py={{ base: '1.5', lg: '3' }}
        >
          <Box css={styles.statement}>
            <chakra.span css={styles.statementTitle}>
              {editable
                ? t('votes.ballot.fix.change_title', { defaultValue: 'Need to change questions or options?' })
                : t('votes.ballot.fix.title', { defaultValue: 'Spotted a mistake?' })}
            </chakra.span>
            <chakra.span css={styles.statementNote}>{fixNote}</chakra.span>
          </Box>
          <Link asChild variant='row-action'>
            <button type='button' disabled={isCloning} onClick={() => void cloneAsDraft(election)}>
              {t('votes.page.duplicate', { defaultValue: 'Duplicate' })}
              <Icon as={ChevronRightIcon} boxSize={{ base: '3.5', lg: 'icon.xs' }} />
            </button>
          </Link>
        </Card.Body>
      )}
      {canManage && election.published && <BallotEditHistory processId={election.id} />}
    </Card.Root>
  )
}
