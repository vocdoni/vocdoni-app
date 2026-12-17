import { Box, Button, Flex, Icon, Text } from '@chakra-ui/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmDialog } from '~components/ui/ConfirmDialog'
import { ResponsiveMenu, type ResponsiveMenuItem } from '~components/ui/ResponsiveMenu'
import { type Group, useAllGroups } from '~src/queries/groups'
import { AddToListIcon, DeleteIcon } from '~theme/icons'
import { useTable } from '../TableProvider'
import { useCensusParam, useGoToFirstPage } from './membersNavigation'
import { useCensusMemberWrites } from './useCensusMemberWrites'

type MemberBulkActionsProps = {
  onDelete: () => void
  onNewCensus: () => void
}

export const MemberBulkActions = ({ onDelete, onNewCensus }: MemberBulkActionsProps) => {
  const { t } = useTranslation()
  const { selectedRows, resetSelectedRows } = useTable()
  const { censusId } = useCensusParam()
  const { data } = useAllGroups()
  const { isPending, addMembers, removeMembers } = useCensusMemberWrites()
  const goToFirstPage = useGoToFirstPage()
  const [confirmingRemove, setConfirmingRemove] = useState(false)
  const census = data?.censuses.find((group) => group.id === censusId)
  const selectedIds = selectedRows.map((row) => row.id)

  const addToCensus = (census: Group) => addMembers(census, selectedIds, resetSelectedRows)
  // Removal leaves the list on page 1, so the page is not left empty.
  const removeFromCensus = (census: Group) =>
    removeMembers(census, selectedIds, () => {
      setConfirmingRemove(false)
      resetSelectedRows()
      goToFirstPage()
    })

  const menuItems: ResponsiveMenuItem[] = [
    ...(data?.censuses ?? []).map((census) => ({
      value: census.id,
      label: t('members.censuses.menu_item', {
        defaultValue: '{{name}} · {{count, number}}',
        name: census.title,
        count: census.membersCount,
      }),
      onSelect: () => addToCensus(census),
    })),
    {
      value: 'new-census',
      label: t('members.censuses.new_item', { defaultValue: 'New census…' }),
      onSelect: onNewCensus,
    },
  ]

  return (
    <Flex gap='2' align='center' flexWrap='wrap'>
      <Text textStyle='body-strong'>
        {t('members.table.selected_short', {
          defaultValue: '{{count}} selected',
          count: selectedRows.length,
        })}
      </Text>
      <Button size='sm' variant='link' onClick={resetSelectedRows}>
        {t('members.table.clear_selection', { defaultValue: 'Clear selection' })}
      </Button>
      <Box flex='1' />
      {censusId ? (
        census && (
          <>
            <Button size='sm' variant='outline' disabled={isPending} onClick={() => setConfirmingRemove(true)}>
              {t('members.censuses.remove', { defaultValue: 'Remove from census' })}
            </Button>
            {confirmingRemove && (
              <ConfirmDialog
                open
                onOpenChange={({ open }) => (!open ? setConfirmingRemove(false) : undefined)}
                title={t('members.censuses.remove_confirm.title', {
                  defaultValue: 'Remove from "{{name}}"?',
                  name: census.title,
                })}
                description={t('members.censuses.remove_confirm.description', {
                  defaultValue: 'The members stay in the members list and in the other censuses they are in.',
                })}
                // Only a census that votes use has a live-votes consequence worth warning about.
                warning={
                  census.censusIds.length > 0
                    ? t('members.censuses.remove_confirm.warning', {
                        defaultValue: 'Votes use this census: these members will no longer be able to vote in them.',
                      })
                    : undefined
                }
                confirmText={t('members.censuses.remove_confirm.confirm', { defaultValue: 'Remove members' })}
                cancelText={t('memberbase.delete_member.cancel', { defaultValue: 'No, go back' })}
                loading={isPending}
                onConfirm={() => removeFromCensus(census)}
              />
            )}
          </>
        )
      ) : (
        <>
          <ResponsiveMenu
            label={t('members.censuses.add_to', { defaultValue: 'Add to a census' })}
            trigger={
              <Button size='sm' variant='outline'>
                <Icon as={AddToListIcon} />
                {t('members.censuses.add_to', { defaultValue: 'Add to a census' })}
              </Button>
            }
            items={menuItems}
          />
          <Button size='sm' variant='danger' onClick={() => onDelete()}>
            <Icon as={DeleteIcon} />
            {t('members.table.bulk_delete', { defaultValue: 'Delete' })}
          </Button>
        </>
      )}
    </Flex>
  )
}
