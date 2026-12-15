import { Button, Flex, Icon, Text } from '@chakra-ui/react'
import { Trans, useTranslation } from 'react-i18next'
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
  const { selectedRows } = useTable()

  return (
    <Flex
      gap='4'
      align='center'
      minH='toolbar'
      flexDir={{ base: 'column', md: 'row' }}
      alignItems={{ base: 'stretch', md: 'center' }}
    >
      {selectedRows.length > 0 ? (
        <>
          <Text textStyle='body-sm' color='fg.muted'>
            <Trans
              i18nKey='members.table.selected'
              count={selectedRows.length}
              components={{ strong: <Text as='span' textStyle='body-sm' fontWeight='extrabold' display='inline' /> }}
              defaults='Selected: <strong>{{count}} member</strong>'
            />
          </Text>
          <CreateGroupButton>{t('members.table.create_group', { defaultValue: 'Create group' })}</CreateGroupButton>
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
        </>
      ) : (
        <Text textStyle='body-sm' color='fg.muted'>
          <Trans i18nKey='members.table.select_hint' defaults='Select members to perform bulk actions' />
        </Text>
      )}
    </Flex>
  )
}
