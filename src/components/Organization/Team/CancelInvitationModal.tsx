import { useTranslation } from 'react-i18next'
import { useToast } from '~components/Toast'
import { ConfirmDialog } from '~components/ui/ConfirmDialog'
import { useCancelInvitation } from './queries'
import type { PendingUserModalProps } from './types'

export const CancelInvitationModal = ({ open, onOpenChange, user }: PendingUserModalProps) => {
  const { t } = useTranslation()
  const toast = useToast()
  const cancelInvitation = useCancelInvitation()
  const onClose = () => onOpenChange({ open: false })

  const cancelInvitationHandler = () => {
    cancelInvitation.mutate(user.id, {
      onSuccess: () => {
        toast({
          title: t('team.actions.cancel_invitation_success', { defaultValue: 'Invitation cancelled successfully' }),
          type: 'success',
          duration: 5000,
          isClosable: true,
        })
        onClose()
      },
      onError: (error: Error) => {
        toast({
          title: t('team.actions.cancel_invitation_error', { defaultValue: 'Error cancelling invitation' }),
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
      title={t('team.cancel_invitation.title', { defaultValue: 'Are you sure?' })}
      description={t('team.cancel_invitation.confirmation', {
        defaultValue: 'This will cancel the invitation. The person will not be able to join your organization.',
      })}
      open={open}
      onOpenChange={onOpenChange}
      cancelText={t('team.cancel_invitation.cancel', { defaultValue: 'Cancel' })}
      confirmText={t('team.cancel_invitation.confirm', { defaultValue: 'Cancel invitation' })}
      loading={cancelInvitation.isPending}
      onConfirm={cancelInvitationHandler}
    />
  )
}
