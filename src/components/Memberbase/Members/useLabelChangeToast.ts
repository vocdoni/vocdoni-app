import { useTranslation } from 'react-i18next'
import { useToast } from '~components/Toast'
import { type AssignLabelsRequest, useAssignLabels } from '~src/queries/labels'

export type LabelChange = {
  name: string
  // Added to the members, or removed from them
  adding: boolean
  // Members that changed, and members that were already in the state asked for
  changed: number
  unchanged: number
  // Reverses the change for exactly the members that changed. Undefined where no undo is offered.
  undo?: AssignLabelsRequest
}

// The toast after a label is added to or removed from members. Its Undo sends the inverse change.
export const useLabelChangeToast = () => {
  const { t } = useTranslation()
  const toast = useToast()
  const assign = useAssignLabels()

  const undoChange = async (undo: AssignLabelsRequest) => {
    try {
      await assign.mutateAsync(undo)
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
    // Nothing to undo when no member changed
    const undo = change.changed > 0 ? change.undo : undefined
    toast({
      title: title(change),
      type: 'success',
      duration: 6000,
      isClosable: true,
      action: undo
        ? {
            label: t('members.labels.bulk.undo', { defaultValue: 'Undo' }),
            onClick: () => undoChange(undo),
          }
        : undefined,
    })
  }
}
