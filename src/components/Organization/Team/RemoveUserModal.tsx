import { useTranslation } from 'react-i18next'
import { useToast } from '~components/Toast'
import { ConfirmDialog } from '~components/ui/ConfirmDialog'
import { useRemoveUserMutation } from '~src/queries/organization'
import type { ActiveUserModalProps } from './types'

export const RemoveUserModal = ({ open, onOpenChange, user }: ActiveUserModalProps) => {
  const { t } = useTranslation()
  const toast = useToast()
  const removeUser = useRemoveUserMutation()
  const onClose = () => onOpenChange({ open: false })

  const id = user.info?.id

  const removeUserHandler = () => {
    removeUser.mutate(id, {
      onSuccess: () => {
        toast({
          title: t('team.remove_member.success', { defaultValue: 'Member removed successfully' }),
          type: 'success',
          duration: 5000,
          isClosable: true,
        })
        onClose()
      },
      onError: (error: Error) => {
        toast({
          title: t('team.remove_member.error', { defaultValue: 'Error removing member' }),
          description: error.message,
          type: 'error',
          duration: 5000,
          isClosable: true,
        })
      },
    })
  }

  return (
    <ConfirmDialog
      title={t('team.remove_member.title', { defaultValue: 'Are you sure?' })}
      description={t('team.remove_member.confirmation', {
        defaultValue: 'This will remove {{name}} from your team. They will no longer have access to your organization.',
        name: `${user.info.firstName} ${user.info.lastName}`,
      })}
      open={open}
      onOpenChange={onOpenChange}
      cancelText={t('team.remove_member.cancel', { defaultValue: 'Cancel' })}
      confirmText={t('team.remove_member.confirm', { defaultValue: 'Remove' })}
      loading={removeUser.isPending}
      onConfirm={removeUserHandler}
    />
  )
}
