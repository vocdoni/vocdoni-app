import {
  Box,
  Button,
  Card,
  Checkbox,
  Flex,
  IconButton,
  Menu,
  Switch,
  Table,
  Text,
  useDisclosure,
} from '@chakra-ui/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MoreIcon, SettingsIcon } from '~theme/icons'
import { useSearchParams } from 'react-router'
import { PanelDrawer } from '~components/ui/Drawer'
import RoutedPaginatedTableFooter from '~components/Pagination/PaginatedTableFooter'
import {
  DEFAULT_MEMBER_SORT,
  isMemberSortField,
  Member,
  MemberSort,
  MemberSortField,
  nextMemberSort,
  parseMemberSort,
} from '~src/queries/members'
import { useTableAsCards } from '~components/ui/useTableAsCards'
import { useTable } from '../TableProvider'
import { ImportProgress } from './Import'
import { MemberManager } from './Manager'
import { DeleteMemberModal, DeleteModes } from './DeleteMembersDialog'
import { AddMembersToGroupDrawer } from './AddToGroupDrawer'
import { AddMembersToCensusDrawer } from './AddToCensusDrawer'
import { MemberFilters } from './MembersToolbar'
import { MemberBulkActions } from './SelectionBar'
import { MembersList, SortableColumnHeader } from './MembersTableView'
import { MembersCardList } from './MembersCards'
import { useGoToFirstPage, writeMemberSort } from './membersNavigation'
import { MembersRangeSummary } from './MembersFooter'
import { MembersHeaderActions } from './MembersHeaderActions'

type MemberActionsProps = {
  member: Member
  onDelete: () => void
  onAddToGroup: () => void
  onAddToCensus: () => void
}

export const MemberActions = ({ member, onDelete, onAddToGroup, onAddToCensus }: MemberActionsProps) => {
  const { t } = useTranslation()
  const { open: isEditOpen, onOpen: onEditOpen, onClose: onEditClose } = useDisclosure()

  return (
    <>
      <Menu.Root>
        <Menu.Trigger asChild>
          <IconButton variant='ghost' size='sm' aria-label={t('members.table.actions', { defaultValue: 'Actions' })}>
            <MoreIcon />
          </IconButton>
        </Menu.Trigger>
        <Menu.Positioner>
          <Menu.Content minW='[120px]'>
            <Menu.Item value='edit' onSelect={() => onEditOpen()}>
              {t('members.table.edit', { defaultValue: 'Edit' })}
            </Menu.Item>
            <Menu.Item value='add-to-group' onSelect={onAddToGroup}>
              {t('members.table.add_to_group', { defaultValue: 'Add to Group' })}
            </Menu.Item>
            <Menu.Item value='add-to-census' onSelect={onAddToCensus}>
              {t('members.table.add_to_census', { defaultValue: 'Add to census' })}
            </Menu.Item>
            <Menu.Separator />
            <Menu.Item value='delete' color='danger.action' onSelect={onDelete}>
              {t('members.table.delete', { defaultValue: 'Delete' })}
            </Menu.Item>
          </Menu.Content>
        </Menu.Positioner>
      </Menu.Root>
      <MemberManager member={member} open={isEditOpen} onOpenChange={(open) => (open ? onEditOpen() : onEditClose())} />
    </>
  )
}

const ColumnManager = () => {
  const { t } = useTranslation()
  const { open: isOpen, onOpen, onClose } = useDisclosure()
  const { columns, setColumns } = useTable()

  const toggleColumn = (columnId: string, visible: boolean) => {
    const updatedColumns = columns.map((col) => (col.id === columnId ? { ...col, visible } : col))
    setColumns(updatedColumns)
  }

  return (
    <>
      <IconButton
        aria-label={t('members.table.manage_columns', { defaultValue: 'Manage Columns' })}
        variant='ghost'
        size='sm'
        onClick={onOpen}
      >
        <SettingsIcon />
      </IconButton>
      <PanelDrawer
        open={isOpen}
        placement='end'
        onOpenChange={({ open }) => (!open ? onClose() : undefined)}
        title={t('members.table.manage_columns', { defaultValue: 'Manage Columns' })}
        description={t('members.table.manage_columns_description', {
          defaultValue: 'Customize which columns are displayed in the members table.',
        })}
      >
        {/* The API never returns the password, so it has nothing to show; it stays in the column list because the member form, CSV mapper and template read their fields from it. */}
        {columns
          .filter((col) => col.id !== 'password')
          .map((col) => (
            <Flex key={col.id} justify='space-between' align='center' my='2'>
              <Text>{col.label}</Text>
              <Switch.Root
                checked={col.visible}
                onCheckedChange={({ checked }) => toggleColumn(col.id, checked === true)}
                aria-label={t('members.table.toggle_column', {
                  defaultValue: `Toggle column {{column}}`,
                  column: col.label,
                })}
              >
                <Switch.HiddenInput />
                <Switch.Control>
                  <Switch.Thumb />
                </Switch.Control>
              </Switch.Root>
            </Flex>
          ))}
      </PanelDrawer>
    </>
  )
}

type SortIndicatorProps = {
  sort: MemberSort
  label: string
  onClear: () => void
}

const SortIndicator = ({ sort, label, onClear }: SortIndicatorProps) => {
  const { t } = useTranslation()
  const text =
    sort.sortOrder === 'asc'
      ? t('members.table.sorted_by_asc', { defaultValue: 'Sorted by {{column}}, ascending', column: label })
      : t('members.table.sorted_by_desc', { defaultValue: 'Sorted by {{column}}, descending', column: label })

  return (
    <Flex align='center' gap='2' flexWrap='wrap' fontSize='sm' color='fg.muted'>
      <Text>{text}</Text>
      <Button size='xs' variant='outline' onClick={onClear}>
        {t('members.table.clear_sort', { defaultValue: 'Clear sort' })}
      </Button>
    </Flex>
  )
}

const MembersTable = () => {
  const { t } = useTranslation()
  const [deleteMode, setDeleteMode] = useState<DeleteModes>(DeleteModes.SELECTED)
  const [isDeleteModalOpen, setDeleteModalOpen] = useState(false)
  const { open: isAddToGroupOpen, onOpen: onOpenAddToGroup, onClose: onAddToGroupClose } = useDisclosure()
  const { open: isAddToCensusOpen, onOpen: onOpenAddToCensus, onClose: onAddToCensusClose } = useDisclosure()
  const { allVisibleSelected, someSelected, resetSelectedRows, toggleAll, toggleOne, columns, isPlaceholderData } =
    useTable()
  const isMobile = useTableAsCards()
  const [searchParams] = useSearchParams()
  const goToFirstPage = useGoToFirstPage()
  const urlSort = parseMemberSort(searchParams)
  const activeSort = urlSort ?? DEFAULT_MEMBER_SORT
  const toggleSort = (field: MemberSortField) =>
    goToFirstPage((params) => writeMemberSort(params, nextMemberSort(activeSort, field)))
  // Sort headers exist only in the desktop table, so a URL sort on mobile or on a hidden column needs the indicator.
  const unreachableSortColumn = columns.find((col) => col.id === urlSort?.sortBy && (isMobile || !col.visible))

  const openDeleteSelected = (member?: Member) => {
    setDeleteMode(DeleteModes.SELECTED)
    if (member) {
      resetSelectedRows()
      toggleOne(member.id, true)
    }
    setDeleteModalOpen(true)
  }

  const openAddToGroup = (member?: Member) => {
    if (member) {
      resetSelectedRows()
      toggleOne(member.id, true)
    }
    onOpenAddToGroup()
  }

  const openAddToCensus = (member?: Member) => {
    if (member) {
      resetSelectedRows()
      toggleOne(member.id, true)
    }
    onOpenAddToCensus()
  }

  const openDeleteAll = () => {
    setDeleteMode(DeleteModes.ALL)
    setDeleteModalOpen(true)
  }

  const clearSort = () => goToFirstPage((params) => writeMemberSort(params, null))

  return (
    <>
      <ImportProgress />
      <Card.Root variant='frame'>
        <Flex direction={{ base: 'column', lg: 'row' }} p='4' gap='2'>
          <Flex direction='column' flex={1} gap='2'>
            <MemberFilters onDelete={openDeleteAll} />
            <MemberBulkActions
              onDelete={openDeleteSelected}
              onAddToGroup={openAddToGroup}
              onAddToCensus={openAddToCensus}
            />
          </Flex>
          <MembersHeaderActions />
        </Flex>
        {urlSort && unreachableSortColumn && (
          <Box px='4' pb='4'>
            <SortIndicator sort={urlSort} label={unreachableSortColumn.label} onClear={clearSort} />
          </Box>
        )}
        {isMobile ? (
          <Box p='4'>
            <Flex justify='space-between' align='center' mb='3'>
              <Checkbox.Root
                checked={allVisibleSelected ? true : someSelected ? 'indeterminate' : false}
                onCheckedChange={({ checked }) => toggleAll(checked === true)}
                disabled={isPlaceholderData}
              >
                <Checkbox.HiddenInput />
                <Checkbox.Control />
                <Checkbox.Label>{t('members.table.select_all', { defaultValue: 'Select all' })}</Checkbox.Label>
              </Checkbox.Root>
              <ColumnManager />
            </Flex>
            <MembersCardList
              openDeleteSelected={openDeleteSelected}
              onAddToGroup={openAddToGroup}
              onAddToCensus={openAddToCensus}
            />
            <Box pt='4'>
              <RoutedPaginatedTableFooter rowsPerPage={false} summary={<MembersRangeSummary />} />
            </Box>
          </Box>
        ) : (
          <Table.ScrollArea>
            <Table.Root variant='outline'>
              <Table.Header>
                <Table.Row>
                  <Table.ColumnHeader width='table.action'>
                    <Checkbox.Root
                      checked={allVisibleSelected ? true : someSelected ? 'indeterminate' : false}
                      onCheckedChange={({ checked }) => toggleAll(checked === true)}
                      disabled={isPlaceholderData}
                    >
                      <Checkbox.HiddenInput
                        aria-label={t('members.table.select_all', { defaultValue: 'Select all' })}
                      />
                      <Checkbox.Control />
                    </Checkbox.Root>
                  </Table.ColumnHeader>
                  {columns
                    .filter((col) => col.visible)
                    .map((col) =>
                      isMemberSortField(col.id) ? (
                        <SortableColumnHeader
                          key={col.id}
                          column={col}
                          field={col.id}
                          sort={activeSort}
                          onToggleSort={toggleSort}
                        />
                      ) : (
                        <Table.ColumnHeader key={col.id}>{col.label}</Table.ColumnHeader>
                      )
                    )}
                  <Table.ColumnHeader width='table.action'>
                    <ColumnManager />
                  </Table.ColumnHeader>
                </Table.Row>
              </Table.Header>
              <MembersList
                openDeleteSelected={openDeleteSelected}
                onAddToGroup={openAddToGroup}
                onAddToCensus={openAddToCensus}
              />
              <Table.Caption p='4'>
                <RoutedPaginatedTableFooter rowsPerPage={false} summary={<MembersRangeSummary />} />
              </Table.Caption>
            </Table.Root>
          </Table.ScrollArea>
        )}
      </Card.Root>
      <DeleteMemberModal isOpen={isDeleteModalOpen} onClose={() => setDeleteModalOpen(false)} mode={deleteMode} />
      <AddMembersToGroupDrawer isOpen={isAddToGroupOpen} onClose={onAddToGroupClose} />
      <AddMembersToCensusDrawer isOpen={isAddToCensusOpen} onClose={onAddToCensusClose} />
    </>
  )
}

export default MembersTable
