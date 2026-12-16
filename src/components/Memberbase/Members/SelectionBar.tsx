import { Box, Button, Flex, Icon, Text } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { paymentErrorToastOptions } from '~components/Pricing/payment-errors'
import { useBuyRoomAction } from '~components/Pricing/useBuyRoomAction'
import { ResponsiveMenu, type ResponsiveMenuItem } from '~components/ui/ResponsiveMenu'
import { useToast } from '~components/Toast'
import { type Group, useAllGroups, useUpdateGroup } from '~src/queries/groups'
import { AddToListIcon, DeleteIcon } from '~theme/icons'
import { useTable } from '../TableProvider'
import { censusWriteErrorMessage } from '../censusErrors'

type MemberBulkActionsProps = {
  onDelete: () => void
  onNewCensus: () => void
}

export const MemberBulkActions = ({ onDelete, onNewCensus }: MemberBulkActionsProps) => {
  const { t } = useTranslation()
  const toast = useToast()
  const buyRoomAction = useBuyRoomAction()
  const { selectedRows, resetSelectedRows } = useTable()
  const { data } = useAllGroups()
  const updateGroup = useUpdateGroup()

  const addToCensus = (census: Group) => {
    updateGroup.mutate(
      { groupId: census.id, body: { addMembers: selectedRows.map((row) => row.id) } },
      {
        onSuccess: () => {
          toast({
            title: t('members.censuses.added', {
              defaultValue: '{{count}} member added to "{{name}}".',
              defaultValue_other: '{{count}} members added to "{{name}}".',
              count: selectedRows.length,
              name: census.title,
            }),
            type: 'success',
            duration: 3000,
            isClosable: true,
          })
          resetSelectedRows()
        },
        onError: (error: Error) => {
          const writeError = censusWriteErrorMessage(t, error)
          toast({
            title: t('members.censuses.add_error', { defaultValue: 'Could not add the members' }),
            description: writeError?.message,
            type: 'error',
            duration: 3000,
            isClosable: true,
            action: buyRoomAction(error),
            ...(writeError?.payment ? paymentErrorToastOptions : {}),
          })
        },
      }
    )
  }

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
    </Flex>
  )
}
