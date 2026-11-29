import { Text } from '@chakra-ui/react'
import { Trans, useTranslation } from 'react-i18next'
import { useToast } from '~components/Toast'
import { ConfirmDialog } from '~components/ui/ConfirmDialog'
import { Group, useDeleteGroup } from '~src/queries/groups'

type DeleteGroupModalProps = {
  group: Group
  isOpen: boolean
  onClose: () => void
}

export const DeleteGroupModal = ({ group, isOpen, onClose }: DeleteGroupModalProps) => {
  const { t } = useTranslation()
  const toast = useToast()
  const deleteGroupMutation = useDeleteGroup()

  const handleDelete = () => {
    deleteGroupMutation.mutate(group.id, {
      onSuccess: () => {
        toast({
          title: t('group.actions.delete_success', { defaultValue: 'Group deleted successfully' }),
          type: 'success',
          duration: 3000,
          closable: true,
        })
        onClose()
      },
      onError: (error) => {
        toast({
          title: t('group.actions.delete_error', { defaultValue: 'Error deleting group' }),
          description: error.message,
          type: 'error',
          duration: 3000,
          closable: true,
        })
      },
    })
  }

  return (
    <ConfirmDialog
      layout='inline'
      title={t('group.actions.delete_confirm_title', { defaultValue: 'Delete Group' })}
      description={
        <Trans
          i18nKey='group.actions.delete_confirm_description'
          values={{ title: group.title }}
          components={{ bold: <Text as='span' textStyle='body-sm' fontWeight='extrabold' /> }}
          defaults='Are you sure you want to delete <bold>{{title}}</bold>? This action cannot be undone and will permanently remove the group from your organization.'
        />
      }
      open={isOpen}
      onOpenChange={({ open }) => (!open ? onClose() : undefined)}
      cancelText={t('group.actions.cancel', { defaultValue: 'Cancel' })}
      confirmText={t('group.actions.delete', { defaultValue: 'Delete' })}
      onConfirm={handleDelete}
    />
  )
}
