import { List, Text } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { ConfirmDialog, type ConfirmDialogProps } from '~components/ui/ConfirmDialog'
import type { ImportRecord, RevertRefusal } from '~queries/member-imports'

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
  const when = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'long', timeStyle: 'short' }).format(
    new Date(record.createdAt)
  )

  return (
    <ConfirmDialog
      {...dialogProps}
      title={t('members.import.undo.title', { defaultValue: 'Undo this import?' })}
      description={
        record.source?.name
          ? t('members.import.undo.description', {
              defaultValue: '“{{file}}”, {{when}}.',
              file: record.source.name,
              when,
            })
          : t('members.import.undo.description_no_file', { defaultValue: 'Imported on {{when}}.', when })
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
      <List.Root variant='marker' size='compact' className='ph-no-capture'>
        {record.added > 0 && (
          <List.Item>
            {t('members.import.undo.removed', {
              defaultValue: 'The member this import added is removed.',
              defaultValue_other: 'The {{count}} members this import added are removed.',
              count: record.added,
            })}
          </List.Item>
        )}
        {record.updated > 0 && (
          <List.Item>
            {t('members.import.undo.restored', {
              defaultValue: 'The member this import changed gets back the data it had.',
              defaultValue_other: 'The {{count}} members this import changed get back the data they had.',
              count: record.updated,
            })}
          </List.Item>
        )}
        {hadLabels && (
          <List.Item>
            {t('members.import.undo.labels', {
              defaultValue: 'The labels this import added are taken off those members.',
            })}
          </List.Item>
        )}
        {record.review > 0 && (
          <List.Item>
            {t('members.import.undo.queued', {
              defaultValue: 'The rows this import queued for review are dropped.',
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
