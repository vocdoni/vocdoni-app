import {
  Button,
  CheckboxControl,
  CheckboxHiddenInput,
  CheckboxRoot,
  Flex,
  Icon,
  Separator,
  Table,
  Text,
} from '@chakra-ui/react'
import { PaginationProvider, usePagination } from '@vocdoni/react-components'
import { useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { TableProvider, useTable } from '~components/Memberbase/TableProvider'
import { PaginatedTableFooter } from '~components/Pagination/PaginatedTableFooter'
import { ConfirmDialog } from '~components/ui/ConfirmDialog'
import { PanelDrawer } from '~components/ui/Drawer'
import { EmptyState } from '~components/ui/EmptyState'
import { ListStateAlert } from '~components/ui/ListStateAlert'
import { ListLoader } from '~components/ui/Loader'
import { Group, useGroupMembers, useUpdateGroup } from '~src/queries/groups'
import { DeleteIcon, EditIcon, VoteIcon } from '~theme/icons'
import { useGroupDisplay, useNavigateToVote } from './hooks'

type ViewMembersDrawerProps = {
  group: Group
  isOpen: boolean
  onClose: () => void
  onEditDrawerOpen: () => void
  openDeleteModal: () => void
}

type GroupMembersProps = {
  group: Group
  isOpen: boolean
}

const GroupMembersTable = ({ groupId, group }: { groupId: string; group: Group }) => {
  const { t } = useTranslation()
  const deleteGroupMembers = useUpdateGroup()
  const [isDeleteMembersModalOpen, setDeleteMembersModalOpen] = useState(false)
  const {
    data,
    isLoading,
    columns,
    selectedRows,
    resetSelectedRows,
    allVisibleSelected,
    isSelected,
    someSelected,
    toggleAll,
    toggleOne,
  } = useTable()
  const isEmpty = data.length === 0 && !isLoading

  const onDeleteMember = (memberIds: string[]) => {
    deleteGroupMembers.mutate({ groupId: groupId, body: { removeMembers: memberIds } })
  }

  return (
    <>
      {!group.isAutoGroup && (
        <Flex gap='4' align='center' minH='toolbar' mb='2'>
          {selectedRows.length > 0 ? (
            <>
              <Text textStyle='body-sm' color='fg.muted'>
                <Trans
                  i18nKey='members.table.selected'
                  count={selectedRows.length}
                  components={{
                    strong: <Text as='span' textStyle='body-sm' fontWeight='extrabold' display='inline' />,
                  }}
                  defaults='Selected: <strong>{{count}} member</strong>'
                />
              </Text>
              <Button onClick={() => setDeleteMembersModalOpen(true)} size='sm' variant='danger'>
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
      )}
      <Table.ScrollArea overflowX='visible' overflowY='visible'>
        {isEmpty ? (
          <EmptyState
            size='sm'
            height='52'
            title={t('group.members.empty', { defaultValue: 'No members found' })}
            description={t('group.members.empty_description', { defaultValue: 'Add members to see them listed here.' })}
          />
        ) : (
          <>
            {isLoading && <ListLoader />}
            <Table.Root variant='outline'>
              <Table.Header>
                <Table.Row>
                  <Table.ColumnHeader width='table.action'>
                    <CheckboxRoot
                      checked={allVisibleSelected ? true : someSelected ? 'indeterminate' : false}
                      onCheckedChange={({ checked }) => toggleAll(checked === true)}
                    >
                      <CheckboxHiddenInput />
                      <CheckboxControl />
                    </CheckboxRoot>
                  </Table.ColumnHeader>
                  {columns.map((col) => (
                    <Table.ColumnHeader key={col.id}>{col.label}</Table.ColumnHeader>
                  ))}
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {data.map((member) => (
                  <Table.Row key={member.id}>
                    <Table.Cell>
                      <CheckboxRoot
                        checked={isSelected(member.id)}
                        onCheckedChange={({ checked }) => toggleOne(member.id, checked === true)}
                      >
                        <CheckboxHiddenInput />
                        <CheckboxControl />
                      </CheckboxRoot>
                    </Table.Cell>
                    {columns.map((column) => (
                      // ph-no-capture: member data is never recorded in session replays
                      <Table.Cell key={column.id} className='ph-no-capture'>
                        {member[column.id]}
                      </Table.Cell>
                    ))}
                  </Table.Row>
                ))}
              </Table.Body>
              <Table.Caption>
                <PaginatedTableFooter />
              </Table.Caption>
            </Table.Root>
          </>
        )}
      </Table.ScrollArea>
      <ConfirmDialog
        layout='inline'
        title={t('group.delete_member.title', { defaultValue: 'Delete Members' })}
        description={t('group.delete_member.subtitle', {
          defaultValue: 'Are you sure you want to delete {{count}} members?',
          count: selectedRows.length,
        })}
        open={isDeleteMembersModalOpen}
        onOpenChange={({ open }) => setDeleteMembersModalOpen(open)}
        cancelText={t('memberbase.delete_member.cancel', { defaultValue: 'Cancel' })}
        confirmText={t('memberbase.delete_member.delete', { defaultValue: 'Delete' })}
        loading={deleteGroupMembers.isPending}
        onConfirm={() => {
          onDeleteMember(selectedRows.map((row) => row.id))
          setDeleteMembersModalOpen(false)
          resetSelectedRows()
        }}
      />
    </>
  )
}

const GroupMembersWithPagination = ({ group, isOpen }: GroupMembersProps) => {
  const { t } = useTranslation()
  const { page } = usePagination()
  const { data, isLoading, error } = useGroupMembers(group.id, page, isOpen)
  const members = data?.members ?? []
  const hasError = !!error && !isLoading

  // An empty group is the table's own empty state; only a failure gets an alert.
  return (
    <>
      <ListStateAlert
        show={hasError}
        title={t('group.members.error', { defaultValue: 'Unable to load group members' })}
        error={error}
      />
      <TableProvider
        data={members}
        loading={isLoading}
        initialColumns={[
          { id: 'name', label: t('group.name', { defaultValue: 'Name' }) },
          { id: 'email', label: t('group.email', { defaultValue: 'Email' }) },
        ]}
      >
        <GroupMembersTable groupId={group.id} group={group} />
      </TableProvider>
    </>
  )
}

const GroupMembersDisplay = ({ group, isOpen }: GroupMembersProps) => {
  const initialPage = 1
  const { data, isLoading } = useGroupMembers(group.id, initialPage, isOpen)

  if (isLoading) {
    return <ListLoader />
  }

  const pagination = data.pagination

  return (
    <PaginationProvider pagination={pagination}>
      <GroupMembersWithPagination group={group} isOpen={isOpen} />
    </PaginationProvider>
  )
}

export const ViewMembersDrawer = ({
  group,
  isOpen,
  onClose,
  onEditDrawerOpen,
  openDeleteModal,
}: ViewMembersDrawerProps) => {
  const { t } = useTranslation()
  const navigateToVote = useNavigateToVote()
  const { displayTitle } = useGroupDisplay(group)

  return (
    <PanelDrawer
      open={isOpen}
      onOpenChange={({ open }) => (!open ? onClose() : undefined)}
      size='lg'
      title={displayTitle}
      description={`${t('group.created_on', {
        defaultValue: 'Created {{date}}',
        date: new Date(group.createdAt).toLocaleDateString(undefined, {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        }),
      })} • ${t('group.members', {
        defaultValue: '{{count}} member',
        defaultValue_other: '{{count}} members',
        count: group.membersCount || 0,
      })}`}
    >
      <GroupMembersDisplay group={group} isOpen={isOpen} />
      <Separator my='4' />
      <Flex direction='column' gap='4'>
        <Text fontWeight='extrabold' textStyle='body-sm'>
          {t('group.actions_title', { defaultValue: 'Actions' })}
        </Text>
        <Text textStyle='caption' color='fg.muted'>
          {t('group.actions_description', {
            defaultValue:
              "When a new vote is created, the system takes a snapshot of the group's members at that moment. Any changes to the member list afterward will not affect the created census.",
          })}
        </Text>
      </Flex>
      <Flex justify='space-between' mt='4' gap='2'>
        <Button size='xs' onClick={() => navigateToVote(group.id)}>
          <Icon as={VoteIcon} boxSize='icon.sm' />
          {t('group.create_vote', { defaultValue: 'Create a Vote' })}
        </Button>
        {!group.isAutoGroup && (
          <>
            <Button variant='outline' onClick={onEditDrawerOpen} size='xs'>
              <Icon as={EditIcon} boxSize='icon.sm' />
              {t('actions.edit', { defaultValue: 'Edit' })}
            </Button>
            <Button onClick={openDeleteModal} variant='danger' size='xs'>
              <Icon as={DeleteIcon} boxSize='icon.sm' />
              {t('group.delete_group', { defaultValue: 'Delete group' })}
            </Button>
          </>
        )}
      </Flex>
    </PanelDrawer>
  )
}
