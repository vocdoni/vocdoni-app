import { Box, Icon, IconButton, Menu, useDisclosure } from '@chakra-ui/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '~components/Toast'
import { InlineLoader } from '~components/ui/Loader'
import { useProfile } from '~src/queries/account'
import { MoreIcon, RefreshIcon, UserCogIcon } from '~theme/icons'
import { CancelInvitationModal } from './CancelInvitationModal'
import { ChangeRoleModal } from './ChangeRoleModal'
import { useResendInvitationMutation } from './queries'
import { RemoveUserModal } from './RemoveUserModal'
import { isActiveUser, type PendingUser, type User } from './types'

type UserRowActionsProps = {
  user: User
}

type PendingActionsProps = {
  user: PendingUser
  closeMenu: () => void
  openCancelInvitation: () => void
}

type ActiveUserActionsProps = {
  openChangeRole: () => void
  openRemoveUser: () => void
}

const PendingInvitationActions = ({ user, closeMenu, openCancelInvitation }: PendingActionsProps) => {
  const { t } = useTranslation()
  const toast = useToast()
  const resendInvitation = useResendInvitationMutation()
  const isLoading = resendInvitation.isPending

  const resendInvitationHandler = () => {
    resendInvitation.mutate(user.id, {
      onSuccess: () => {
        toast({
          title: t('team.actions.resend_invitation_success', {
            defaultValue: 'Invitation resent to {{email}} successfully',
            email: user?.email,
          }),
          type: 'success',
          duration: 5000,
          isClosable: true,
        })
        closeMenu()
      },
      onError: (error: Error) => {
        toast({
          title: t('team.actions.resend_invitation_error', {
            defaultValue: 'Error resending invitation to {{email}}',
            email: user?.email,
          }),
          description: error.message,
          type: 'error',
          duration: 5000,
          isClosable: true,
        })
      },
    })
  }

  return (
    <>
      <Menu.Item value='resend-invitation' disabled={isLoading} onClick={resendInvitationHandler}>
        {isLoading ? <InlineLoader /> : <Icon as={RefreshIcon} />}
        <Box>{t('team.actions.resend_invitation', { defaultValue: 'Resend Invitation' })}</Box>
      </Menu.Item>
      <Menu.Item value='cancel-invitation' color='danger.action' disabled={isLoading} onClick={openCancelInvitation}>
        {t('team.actions.cancel_invitation', { defaultValue: 'Cancel Invitation' })}
      </Menu.Item>
    </>
  )
}

const ActiveUserActions = ({ openChangeRole, openRemoveUser }: ActiveUserActionsProps) => {
  const { t } = useTranslation()

  return (
    <>
      <Menu.Item value='change-role' onClick={openChangeRole} fontSize='sm'>
        <Icon as={UserCogIcon} />
        <Box>{t('team.actions.change_role', { defaultValue: 'Change role' })}</Box>
      </Menu.Item>
      <Menu.Separator />
      <Menu.Item value='remove-user' color='danger.action' fontSize='sm' onClick={openRemoveUser}>
        {t('team.actions.remove_user', { defaultValue: 'Remove user' })}
      </Menu.Item>
    </>
  )
}

export const UserRowActions = ({ user }: UserRowActionsProps) => {
  const { t } = useTranslation()
  const { data: profile, isLoading } = useProfile()
  const { open: isMenuOpen, onOpen: openMenu, onClose: closeMenu } = useDisclosure()
  const [isRoleModalOpen, setRoleModalOpen] = useState(false)
  const [isRemoveUserModalOpen, setRemoveUserModalOpen] = useState(false)
  const [isCancelInvitationModalOpen, setCancelInvitationModalOpen] = useState(false)
  const openChangeRole = () => {
    setRoleModalOpen(true)
    closeMenu()
  }
  const openRemoveUser = () => {
    setRemoveUserModalOpen(true)
    closeMenu()
  }
  const openCancelInvitation = () => {
    setCancelInvitationModalOpen(true)
    closeMenu()
  }

  const isCurrentUser = String(user.info?.id) === String(profile?.id)

  if (isCurrentUser) return null

  return (
    <>
      <Menu.Root
        closeOnSelect={false}
        open={isMenuOpen}
        onOpenChange={({ open }) => (open ? openMenu() : closeMenu())}
        positioning={{ placement: 'bottom-end' }}
      >
        <Menu.Trigger asChild>
          <IconButton
            loading={isLoading}
            ml='auto'
            variant='ghost'
            aria-label={t('team.actions.options', { defaultValue: 'Options' })}
            onClick={openMenu}
          >
            <Icon as={MoreIcon} />
          </IconButton>
        </Menu.Trigger>
        <Menu.Positioner>
          <Menu.Content minW='[unset]'>
            <Menu.ItemGroup>
              {isActiveUser(user) ? (
                <ActiveUserActions openChangeRole={openChangeRole} openRemoveUser={openRemoveUser} />
              ) : (
                <PendingInvitationActions
                  user={user}
                  openCancelInvitation={openCancelInvitation}
                  closeMenu={closeMenu}
                />
              )}
            </Menu.ItemGroup>
          </Menu.Content>
        </Menu.Positioner>
      </Menu.Root>
      {isActiveUser(user) ? (
        <>
          <ChangeRoleModal open={isRoleModalOpen} onOpenChange={({ open }) => setRoleModalOpen(open)} user={user} />
          <RemoveUserModal
            open={isRemoveUserModalOpen}
            onOpenChange={({ open }) => setRemoveUserModalOpen(open)}
            user={user}
          />
        </>
      ) : (
        <CancelInvitationModal
          open={isCancelInvitationModalOpen}
          onOpenChange={({ open }) => setCancelInvitationModalOpen(open)}
          user={user}
        />
      )}
    </>
  )
}
