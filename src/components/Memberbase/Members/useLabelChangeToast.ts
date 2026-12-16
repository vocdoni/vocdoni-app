import { useTranslation } from 'react-i18next'
import { useToast } from '~components/Toast'
import { useAssignLabels } from '~src/queries/labels'
import { useTable } from '../TableProvider'

export type LabelChange = {
  name: string
  labelId: string
  // Added to the members, or removed from them
  adding: boolean
  // Members that changed, and members that were already in the state asked for
  changed: number
  unchanged: number
  // The members the change was asked for, when the list knows them: the selected rows follow them
  memberIds?: string[]
  // The members the change really changed. Its Undo reverses exactly these; absent where no undo is offered.
  changedIds?: string[]
}

// The toast after a label is added to or removed from members. Its Undo sends the inverse change.
export const useLabelChangeToast = () => {
  const { t } = useTranslation()
  const toast = useToast()
  const assign = useAssignLabels()
  const { applyLabelChange } = useTable()

  const undoChange = async (labelId: string, memberIds: string[], adding: boolean) => {
    try {
      await assign.mutateAsync({ ...(adding ? { add: [labelId] } : { remove: [labelId] }), memberIds })
      applyLabelChange(memberIds, labelId, adding)
      toast({
        title: t('members.labels.bulk.undone', { defaultValue: 'Done. The labels are back as they were.' }),
        type: 'success',
        duration: 3000,
        isClosable: true,
      })
    } catch (error) {
      toast({
        title: t('members.labels.bulk.undo_error', { defaultValue: 'Could not undo the change' }),
        description: error.message,
        type: 'error',
        duration: 3000,
        isClosable: true,
      })
    }
  }

  const title = ({ name, adding, changed, unchanged }: LabelChange) => {
    if (!adding) {
      return changed === 0
        ? t('members.labels.bulk.removed_none', {
            defaultValue: 'None of the selected members had "{{name}}".',
            name,
          })
        : t('members.labels.bulk.removed', {
            defaultValue: 'You removed "{{name}}" from {{count}} member.',
            defaultValue_other: 'You removed "{{name}}" from {{count}} members.',
            name,
            count: changed,
          })
    }
    if (changed === 0) {
      return t('members.labels.bulk.added_none', {
        defaultValue: 'Every selected member already had "{{name}}".',
        name,
      })
    }
    if (unchanged > 0) {
      return t('members.labels.bulk.added_some', {
        defaultValue: 'You added "{{name}}" to {{count}} member. The other {{others}} already had it.',
        defaultValue_other: 'You added "{{name}}" to {{count}} members. The other {{others}} already had it.',
        name,
        count: changed,
        others: unchanged,
      })
    }
    return t('members.labels.bulk.added', {
      defaultValue: 'You added "{{name}}" to {{count}} member.',
      defaultValue_other: 'You added "{{name}}" to {{count}} members.',
      name,
      count: changed,
    })
  }

  return (change: LabelChange) => {
    const { labelId, adding, memberIds, changedIds } = change
    if (memberIds) applyLabelChange(memberIds, labelId, adding)
    // Nothing to undo when no member changed
    const undo = changedIds && change.changed > 0 ? changedIds : undefined
    toast({
      title: title(change),
      type: 'success',
      duration: 6000,
      isClosable: true,
      action: undo
        ? {
            label: t('members.labels.bulk.undo', { defaultValue: 'Undo' }),
            onClick: () => undoChange(labelId, undo, !adding),
          }
        : undefined,
    })
  }
}
