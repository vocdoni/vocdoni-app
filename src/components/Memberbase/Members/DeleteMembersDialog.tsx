import { type DialogRootProps } from '@chakra-ui/react'
import { useQueryClient } from '@tanstack/react-query'
import { useOrganization } from '@vocdoni/react-components'
import { useTranslation } from 'react-i18next'
import { ConfirmDialog } from '~components/ui/ConfirmDialog'
import { useToast } from '~components/Toast'
import { QueryKeys } from '~src/queries/keys'
import { useDeleteMembers, useMembersCount } from '~src/queries/members'
import { useTable } from '../TableProvider'
import { useGoToFirstPage } from './membersNavigation'

export enum DeleteModes {
  SELECTED = 'selected',
  ALL = 'all',
}

type DeleteMemberModalProps = {
  isOpen: boolean
  onClose: () => void
  mode: DeleteModes
} & Omit<DialogRootProps, 'children'>

export const DeleteMemberModal = ({ isOpen, onClose, mode, ...props }: DeleteMemberModalProps) => {
  const { t } = useTranslation()
  const toast = useToast()
  const { organization } = useOrganization()
  const deleteMutation = useDeleteMembers()
  // Delete-all sends `{ all: true }`, so the dialog only needs the total, not the member rows.
  const { total: allTotal, isFetching: isFetchingAll } = useMembersCount()
  const { selectedRows, resetSelectedRows } = useTable()
  const queryClient = useQueryClient()
  const goToFirstPage = useGoToFirstPage()
  const selectedCount = mode === DeleteModes.SELECTED ? selectedRows.length : (allTotal ?? 0)
  const ids = selectedRows.map((member) => member.id)
  const isDeleteAllMode = mode === DeleteModes.ALL

  const handleDelete = async () => {
    try {
      const members = isDeleteAllMode ? { all: true } : ids.length > 0 ? { ids } : {}
      await deleteMutation.mutateAsync(members)
      if (mode === DeleteModes.SELECTED) resetSelectedRows()
      toast({
        title: t('memberbase.delete_member.success', {
          defaultValue: 'Member deleted successfully',
          defaultValue_other: 'Members deleted successfully',
          count: selectedCount,
        }),
        type: 'success',
        duration: 3000,
        isClosable: true,
      })
      goToFirstPage()
      onClose()
      await queryClient.invalidateQueries({
        queryKey: QueryKeys.organization.members(organization?.address),
        exact: false,
      })
    } catch (error) {
      toast({
        title: t('memberbase.delete_member.error', {
          defaultValue: 'Error deleting member',
          defaultValue_other: 'Error deleting members',
          count: selectedCount,
        }),
        description: error.message,
        type: 'error',
        duration: 3000,
        isClosable: true,
      })
    }
  }

  return (
    <ConfirmDialog
      layout='inline'
      title={t('memberbase.delete_member.title', { defaultValue: 'Delete Members' })}
      description={
        isFetchingAll
          ? t('memberbase.delete_member.loading', {
              defaultValue: 'Loading members to delete...',
            })
          : t('memberbase.delete_member.subtitle', {
              defaultValue: 'Are you sure you want to delete {{count}} member? This action cannot be undone.',
              defaultValue_other: 'Are you sure you want to delete {{count}} members? This action cannot be undone.',
              count: selectedCount,
            })
      }
      open={isOpen}
      onOpenChange={({ open }) => (!open ? onClose() : undefined)}
      cancelText={t('memberbase.delete_member.cancel', { defaultValue: 'Cancel' })}
      confirmText={t('memberbase.delete_member.delete', { defaultValue: 'Delete' })}
      loading={deleteMutation.isPending || isFetchingAll}
      onConfirm={handleDelete}
      confirmProps={{ disabled: isFetchingAll || selectedCount === 0 }}
      {...props}
    />
  )
}
