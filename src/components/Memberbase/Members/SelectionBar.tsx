import { Box, Button, Flex, Icon, Text } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { ResponsiveMenu, type ResponsiveMenuItem } from '~components/ui/ResponsiveMenu'
import { type Group, useAllGroups } from '~src/queries/groups'
import { AddToListIcon, DeleteIcon } from '~theme/icons'
import { useTable } from '../TableProvider'
import { useCensusParam } from './membersNavigation'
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
  const census = data?.censuses.find((group) => group.id === censusId)
  const selectedIds = selectedRows.map((row) => row.id)

  const addToCensus = (census: Group) => addMembers(census, selectedIds, resetSelectedRows)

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
          <Button
            size='sm'
            variant='outline'
            disabled={isPending}
            onClick={() => removeMembers(census, selectedIds, resetSelectedRows)}
          >
            {t('members.censuses.remove', { defaultValue: 'Remove from census' })}
          </Button>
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
