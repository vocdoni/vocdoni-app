import { chakra, List, Text } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { ConfirmDialog, type ConfirmDialogProps } from '~components/ui/ConfirmDialog'
import { useLabels } from '~queries/labels'
import type { ImportRecord, RevertRefusal } from '~queries/member-imports'
import { formatImportDay } from '../importDate'
import { quotedList } from './quotedList'

type UndoImportDialogProps = Pick<ConfirmDialogProps, 'open' | 'onOpenChange'> & {
  record: ImportRecord
  /** The import put labels on members, from the request or from a column: the undo takes them off */
  hadLabels: boolean
  onConfirm: () => void
  pending: boolean
}

/** Says what the undo does to this import's members, rows and labels, and that a refused undo changes nothing. */
export const UndoImportDialog = ({ record, hadLabels, onConfirm, pending, ...dialogProps }: UndoImportDialogProps) => {
  const { t, i18n } = useTranslation()
  const { data: labelsData } = useLabels()
  const date = formatImportDay(record.createdAt, i18n.resolvedLanguage)
  const when = new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'long', timeStyle: 'short' }).format(
    new Date(record.createdAt)
  )
  // Named only once the labels have loaded; otherwise the generic line stands in
  const labelNames = record.labels
    .map((id) => labelsData?.labels.find((label) => label.id === id)?.name)
    .filter((name): name is string => !!name)

  return (
    <ConfirmDialog
      {...dialogProps}
      title={t('members.import.undo.title', { defaultValue: 'Undo the import of {{date}}?', date })}
      description={
        // ph-no-capture: the file name can be personal, as the import view's
        <chakra.span className='ph-no-capture'>
          {record.source?.name
            ? t('members.import.undo.description', {
                defaultValue: '“{{file}}”, {{when}}.',
                file: record.source.name,
                when,
              })
            : t('members.import.undo.description_no_file', { defaultValue: 'Imported on {{when}}.', when })}
        </chakra.span>
      }
      warning={t('members.import.undo.warning', {
        defaultValue:
          'If a member was edited since, or already has their ballot in a vote in progress, the undo is refused and nothing changes.',
      })}
      confirmText={t('members.import.undo.confirm', { defaultValue: 'Yes, undo it' })}
      cancelText={t('members.import.undo.cancel', { defaultValue: 'No, leave it as it is' })}
      onConfirm={onConfirm}
      loading={pending}
      cancelDisabled={pending}
    >
      <List.Root variant='hanging' size='compact' className='ph-no-capture'>
        {record.added > 0 && (
          <List.Item>
            {t('members.import.undo.removed', {
              defaultValue: 'The new member leaves your list.',
              defaultValue_other: 'The {{count}} new members leave your list.',
              count: record.added,
            })}
          </List.Item>
        )}
        {record.updated > 0 && (
          <List.Item>
            {t('members.import.undo.restored', {
              defaultValue: 'The member that changed goes back to how it was.',
              defaultValue_other: 'The {{count}} members that changed go back to how they were.',
              count: record.updated,
            })}
          </List.Item>
        )}
        {labelNames.length > 0 ? (
          <List.Item>
            {t('members.import.undo.labels_named', {
              defaultValue: 'The label {{labels}} is taken off those members.',
              defaultValue_other: 'The labels {{labels}} are taken off those members.',
              count: labelNames.length,
              labels: quotedList(t, i18n.language, labelNames),
            })}
          </List.Item>
        ) : (
          hadLabels && (
            <List.Item>
              {t('members.import.undo.labels', {
                defaultValue: 'The labels this import added are taken off those members.',
              })}
            </List.Item>
          )
        )}
        {record.review > 0 && (
          <List.Item>
            {t('members.import.undo.queued', {
              defaultValue: 'The member to review is dropped.',
              defaultValue_other: 'The {{count}} members to review are dropped.',
              count: record.review,
            })}
          </List.Item>
        )}
      </List.Root>
      {record.review > 0 && (
        <Text textStyle='dialog-body' color='fg.muted'>
          {t('members.import.undo.answered', {
            defaultValue: 'Rows you already answered in “To review” stay as they are.',
          })}
        </Text>
      )}
    </ConfirmDialog>
  )
}

/** The undo may or may not have run: the job and the record could not say. Nothing is claimed either way. */
export const RevertUnconfirmedMessage = () => {
  const { t } = useTranslation()
  return t('members.import.undo.unconfirmed', {
    defaultValue: 'We could not confirm whether this import was undone. Reload the page to see its current state.',
  })
}

/** The one reason an undo was refused, in a sentence. Nothing changed in any refusal. */
export const RevertRefusalMessage = ({ refusal }: { refusal: RevertRefusal }) => {
  const { t } = useTranslation()

  switch (refusal.kind) {
    case 'notRevertible':
      return t('members.import.undo.refusal.notRevertible', {
        defaultValue: 'This import can no longer be undone.',
      })
    case 'pastWindow':
      return t('members.import.undo.refusal.pastWindow', {
        defaultValue: 'The time to undo this import has passed.',
      })
    case 'memberEdited':
      return refusal.memberIds.length > 0
        ? t('members.import.undo.refusal.memberEdited', {
            defaultValue: 'One member was edited since this import.',
            defaultValue_other: '{{count}} members were edited since this import.',
            count: refusal.memberIds.length,
          })
        : t('members.import.undo.refusal.memberEditedUnknown', {
            defaultValue: 'A member was edited since this import.',
          })
    case 'signedFor':
      return t('members.import.undo.refusal.signedFor', {
        defaultValue: 'A member this import added already has their ballot in a vote in progress.',
      })
    case 'busy':
      return t('members.import.undo.refusal.busy', {
        defaultValue: 'Members are being updated right now. Try again in a few minutes.',
      })
  }
}
