import { Box, Button, Flex, Icon, Text } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { AddToListIcon, AddUserIcon, DeleteIcon } from '~theme/icons'
import { useTable } from '../TableProvider'
import { CreateGroupButton } from './CreateGroupButton'

type MemberBulkActionsProps = {
  onDelete: () => void
  onAddToGroup: () => void
  onAddToCensus: () => void
}

export const MemberBulkActions = ({ onDelete, onAddToGroup, onAddToCensus }: MemberBulkActionsProps) => {
  const { t } = useTranslation()
  const { selectedRows, resetSelectedRows } = useTable()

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
      <CreateGroupButton size='sm' variant='outline'>
        {t('members.table.create_group', { defaultValue: 'Create group' })}
      </CreateGroupButton>
      <Button size='sm' variant='outline' onClick={() => onAddToGroup()}>
        <Icon as={AddUserIcon} />
        {t('members.table.add_to_group', { defaultValue: 'Add to Group' })}
      </Button>
      <Button size='sm' variant='outline' onClick={() => onAddToCensus()}>
        <Icon as={AddToListIcon} />
        {t('members.table.add_to_census', { defaultValue: 'Add to census' })}
      </Button>
      <Button size='sm' variant='danger' onClick={() => onDelete()}>
        <Icon as={DeleteIcon} />
        {t('members.table.bulk_delete', { defaultValue: 'Delete' })}
      </Button>
    </Flex>
  )
}
