import { Button, Flex, Icon, Text } from '@chakra-ui/react'
import { censusGrowthPaymentErrorMessage, paymentErrorToastOptions } from '~components/Pricing/payment-errors'
import { useBuyRoomAction } from '~components/Pricing/useBuyRoomAction'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { UsersIcon } from '~theme/icons'
import { Select } from '~components/Form/Select'
import { PanelDrawer } from '~components/ui/Drawer'
import { useToast } from '~components/Toast'
import { useGroups, useUpdateGroup } from '~src/queries/groups'
import { useTable } from '../TableProvider'

type AddMembersToGroupDrawerProps = {
  isOpen: boolean
  onClose: () => void
}

export const AddMembersToGroupDrawer = ({ isOpen, onClose }: AddMembersToGroupDrawerProps) => {
  const { t } = useTranslation()
  const toast = useToast()
  const buyRoomAction = useBuyRoomAction()
  const { data: allGroups } = useGroups()
  const data = (allGroups ?? []).filter((g) => !g.isAutoGroup)
  const [selectedGroup, setSelectedGroup] = useState<{ id: string; title: string } | null>(null)
  const addMemberToGroup = useUpdateGroup()
  const { selectedRows, resetSelectedRows } = useTable()

  const handleAddToGroup = () => {
    addMemberToGroup.mutate(
      { groupId: selectedGroup.id, body: { addMembers: selectedRows.map((row) => row.id) } },
      {
        onSuccess: () => {
          toast({
            title: t('members.table.add_to_group_success', { defaultValue: 'Members added to group successfully' }),
            type: 'success',
            duration: 3000,
            isClosable: true,
          })
          resetSelectedRows()
          onClose()
        },
        onError: (error: Error) => {
          const paymentMessage = censusGrowthPaymentErrorMessage(t, error)
          toast({
            title: t('members.table.add_to_group_error', { defaultValue: 'Error adding members to the group' }),
            description: paymentMessage ?? error.message,
            type: 'error',
            duration: 3000,
            isClosable: true,
            action: buyRoomAction(error),
            ...(paymentMessage ? paymentErrorToastOptions : {}),
          })
        },
      }
    )
  }

  return (
    <PanelDrawer
      open={isOpen}
      placement='end'
      onOpenChange={({ open }) => (!open ? onClose() : undefined)}
      size='sm'
      title={t('members.table.add_to_group', { defaultValue: 'Add to Group' })}
      description={t('members.table.add_to_group_description', {
        defaultValue: 'Select a group to add the members to.',
      })}
      bodyProps={{ display: 'flex', flexDirection: 'column', gap: '4' }}
    >
      <Select
        placeholder={t('members.table.select_group', { defaultValue: 'Select group' })}
        options={data}
        getOptionLabel={(option) => (
          <Flex align='center' gap='2'>
            {option.title}
            <Text textStyle='body-sm' color='fg.muted'>
              <Icon as={UsersIcon} />
              {option.membersCount}
            </Text>
          </Flex>
        )}
        getOptionValue={(option) => option.id}
        value={selectedGroup}
        onChange={(option) => setSelectedGroup(option)}
      />

      {selectedGroup && (
        <Text textStyle='body-sm' color='fg.muted'>
          {t('members.table.add_to_group_confirmation', {
            defaultValue: 'You will add {{count}} members to the "{{group}}" group.',
            count: selectedRows.length,
            group: selectedGroup.title,
          })}
        </Text>
      )}

      <Button onClick={handleAddToGroup} mt='2' width='full' disabled={!selectedGroup || selectedRows.length === 0}>
        {t('members.table.add_to_group_button', {
          defaultValue: 'Add {{count}} member',
          count: selectedRows.length,
        })}
      </Button>
    </PanelDrawer>
  )
}
