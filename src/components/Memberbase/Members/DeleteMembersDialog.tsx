import { List, type DialogRootProps } from '@chakra-ui/react'
import { useQueryClient } from '@tanstack/react-query'
import { useOrganization } from '@vocdoni/react-components'
import { useTranslation } from 'react-i18next'
import { ConfirmDialog } from '~components/ui/ConfirmDialog'
import { useToast } from '~components/Toast'
import { QueryKeys } from '~src/queries/keys'
import { useDeleteMembers, useMembersCount } from '~src/queries/members'
import { type SelectedRow, useTable } from '../TableProvider'
import { memberAlias } from './memberAlias'
import { useGoToFirstPage } from './membersNavigation'

// The names listed in the dialog; the rest are counted.
const LISTED_NAMES = 6

export enum DeleteModes {
  SELECTED = 'selected',
  ALL = 'all',
}

type DeleteMemberModalProps = {
  isOpen: boolean
  onClose: () => void
  mode: DeleteModes
  // Deletes these members instead of the table's selection (a member deleted from its own row)
  rows?: SelectedRow[]
  // Called once the members are deleted, before the list moves to page 1: 'all' or the deleted ids
  onDeleted?: (deleted: 'all' | string[]) => void
} & Omit<DialogRootProps, 'children'>

export const DeleteMemberModal = ({ isOpen, onClose, mode, rows, onDeleted, ...props }: DeleteMemberModalProps) => {
  const { t } = useTranslation()
  const toast = useToast()
  const { organization } = useOrganization()
  const deleteMutation = useDeleteMembers()
  // Delete-all sends `{ all: true }`, so the dialog only needs the total, not the member rows.
  const { total: allTotal, isFetching: isFetchingAll } = useMembersCount()
  const { selectedRows: tableSelection, resetSelectedRows, toggleOne } = useTable()
  const selectedRows = rows ?? tableSelection
  const queryClient = useQueryClient()
  const goToFirstPage = useGoToFirstPage()
  const selectedCount = mode === DeleteModes.SELECTED ? selectedRows.length : (allTotal ?? 0)
  const ids = selectedRows.map((member) => member.id)
  const isDeleteAllMode = mode === DeleteModes.ALL

  const handleDelete = async () => {
    try {
      const members = isDeleteAllMode ? { all: true } : ids.length > 0 ? { ids } : {}
      await deleteMutation.mutateAsync(members)
      if (mode === DeleteModes.SELECTED) {
        if (rows) rows.forEach((row) => toggleOne(row.id, false))
        else resetSelectedRows()
      }
      onDeleted?.(isDeleteAllMode ? 'all' : ids)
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

  const singleName = !isDeleteAllMode && selectedRows.length === 1 ? memberAlias(selectedRows[0]) : ''
  const fallbackName = t('members.table.this_member', { defaultValue: 'this member' })
  const title = t('memberbase.delete_member.title', {
    defaultValue: 'Delete {{name}}?',
    defaultValue_other: 'Delete {{count}} members?',
    count: selectedCount,
    name: singleName || fallbackName,
  })

  return (
    <ConfirmDialog
      // ph-no-capture: the title carries the member's name, which session replays must not record.
      title={singleName ? <span className='ph-no-capture'>{title}</span> : title}
      description={
        isFetchingAll
          ? t('memberbase.delete_member.loading', {
              defaultValue: 'Loading members to delete...',
            })
          : t('memberbase.delete_member.subtitle', {
              defaultValue:
                'They will be removed from the members list and from every census they are in. This cannot be undone.',
            })
      }
      open={isOpen}
      onOpenChange={({ open }) => (!open ? onClose() : undefined)}
      cancelText={t('memberbase.delete_member.cancel', { defaultValue: 'No, go back' })}
      confirmText={t('memberbase.delete_member.delete', {
        defaultValue: 'Delete member',
        defaultValue_other: 'Delete {{count}} members',
        count: selectedCount,
      })}
      loading={deleteMutation.isPending || isFetchingAll}
      onConfirm={handleDelete}
      confirmProps={{ disabled: isFetchingAll || selectedCount === 0 }}
      {...props}
    >
      {!isDeleteAllMode && selectedRows.length > 0 && (
        // ph-no-capture: the listed names are member data, which session replays must not record.
        <List.Root variant='marker' className='ph-no-capture'>
          {selectedRows.slice(0, LISTED_NAMES).map((row) => (
            <List.Item key={row.id}>{memberAlias(row) || fallbackName}</List.Item>
          ))}
          {selectedRows.length > LISTED_NAMES && (
            <List.Item>
              {t('memberbase.delete_member.and_more', {
                defaultValue: 'and {{count}} more',
                count: selectedRows.length - LISTED_NAMES,
              })}
            </List.Item>
          )}
        </List.Root>
      )}
    </ConfirmDialog>
  )
}
