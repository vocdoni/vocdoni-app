import { Box, Button, Card, Checkbox, Flex, Table, Text, useDisclosure } from '@chakra-ui/react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useOutletContext, useSearchParams } from 'react-router'
import { useRoutedPagination } from '@vocdoni/react-components'
import RoutedPaginatedTableFooter from '~components/Pagination/PaginatedTableFooter'
import {
  DEFAULT_MEMBER_SORT,
  MemberSortField,
  nextMemberSort,
  parseMemberSort,
  useMembersCount,
} from '~src/queries/members'
import { useTableAsCards } from '~components/ui/useTableAsCards'
import { useAuth } from '~components/Auth/useAuth'
import { ImportProgress } from '../Import/ImportProgress'
import { getStoredImportJobId, readAccountId, setStoredImportJobId } from '../importJobStorage'
import { useTable } from '../TableProvider'
import { DeleteMemberModal, DeleteModes } from './DeleteMembersDialog'
import { AddMembersToGroupDrawer } from './AddToGroupDrawer'
import { AddMembersToCensusDrawer } from './AddToCensusDrawer'
import { MemberFilters } from './MembersToolbar'
import { MemberBulkActions } from './SelectionBar'
import { MembersList, SortableColumnHeader } from './MembersTableView'
import { MembersCardList } from './MembersCards'
import { useCensusParam, useGoToFirstPage, writeMemberSort } from './membersNavigation'
import { MembersRangeSummary } from './MembersFooter'
import { MembersHeaderActions } from './MembersHeaderActions'
import { DiscardChangesDialog, useOpenMember } from './MembersShared'
import { type MemberbaseTabsContext } from '..'

const SORTABLE_COLUMNS: MemberSortField[] = ['memberNumber', 'name', 'surname', 'email']

const MembersTable = () => {
  const { t } = useTranslation()
  const [deleteMode, setDeleteMode] = useState<DeleteModes>(DeleteModes.SELECTED)
  const [isDeleteModalOpen, setDeleteModalOpen] = useState(false)
  const { open: isAddToGroupOpen, onOpen: onOpenAddToGroup, onClose: onAddToGroupClose } = useDisclosure()
  const { open: isAddToCensusOpen, onOpen: onOpenAddToCensus, onClose: onAddToCensusClose } = useDisclosure()
  const {
    allVisibleSelected,
    someSelected,
    selectedRows,
    resetSelectedRows,
    toggleAll,
    isPlaceholderData,
    data,
    isLoading,
    error,
  } = useTable()
  const openMember = useOpenMember(data)
  const { currentAddress } = useAuth()
  const accountId = readAccountId(currentAddress)
  const [importJobId, setImportJobId] = useState(() => getStoredImportJobId(accountId))
  useEffect(() => {
    setImportJobId(getStoredImportJobId(accountId))
  }, [accountId])
  const { debouncedSearch } = useOutletContext<MemberbaseTabsContext>()
  const { total } = useMembersCount()
  // A census has no search or sort of its own yet: its rows are the census's members as the API lists them.
  const { censusId } = useCensusParam()
  const searching = !censusId && !!debouncedSearch
  const { page, pagination } = useRoutedPagination()
  const isCards = useTableAsCards()
  // An open row with unsaved changes keeps its layout: a switch would unmount its form and drop the edits.
  const layout = useRef(isCards)
  if (!openMember.hasChanges) layout.current = isCards
  const [searchParams] = useSearchParams()
  const goToFirstPage = useGoToFirstPage()
  const replaceWithFirstPage = useGoToFirstPage({ replace: true })
  // A new search starts on page 1: on a later page, its matches can sit past the last page and read as no results.
  const lastSearch = useRef(debouncedSearch)
  useEffect(() => {
    if (lastSearch.current === debouncedSearch) return
    lastSearch.current = debouncedSearch
    if (page !== 1) replaceWithFirstPage()
  }, [debouncedSearch])
  const urlSort = parseMemberSort(searchParams)
  const activeSort = urlSort ?? DEFAULT_MEMBER_SORT
  const toggleSort = (field: MemberSortField) =>
    goToFirstPage((params) => writeMemberSort(params, nextMemberSort(activeSort, field)))

  const sortLabels: Record<MemberSortField, string> = {
    memberNumber: t('members.table.number_column', { defaultValue: 'No.' }),
    name: t('members.fields.firstname', { defaultValue: 'First name' }),
    surname: t('members.fields.surname', { defaultValue: 'Last name' }),
    email: t('members.fields.email', { defaultValue: 'Email' }),
  }
  const count = pagination?.totalItems ?? 0
  // Nothing is said until the list has loaded: its fallback pagination reads "0 members" while loading.
  const isCountKnown = !isLoading && !error && (!searching || total !== undefined)
  const countText = searching
    ? t('members.table.count_of', {
        defaultValue: '{{count, number}} member of {{total, number}}',
        defaultValue_other: '{{count, number}} members of {{total, number}}',
        count,
        total,
      })
    : t('members.table.count', {
        defaultValue: '{{count, number}} member',
        defaultValue_other: '{{count, number}} members',
        count,
      })
  const sortText =
    activeSort.sortOrder === 'asc'
      ? t('members.table.sorted_by_asc', {
          defaultValue: 'Sorted by {{column}}, ascending',
          column: sortLabels[activeSort.sortBy],
        })
      : t('members.table.sorted_by_desc', {
          defaultValue: 'Sorted by {{column}}, descending',
          column: sortLabels[activeSort.sortBy],
        })

  const openDeleteSelected = () => {
    setDeleteMode(DeleteModes.SELECTED)
    setDeleteModalOpen(true)
  }

  const openDeleteAll = () => {
    setDeleteMode(DeleteModes.ALL)
    setDeleteModalOpen(true)
  }

  const clearSort = () => goToFirstPage((params) => writeMemberSort(params, null))

  // The selection belongs to the rows on screen: a census switch shows other rows.
  useEffect(() => resetSelectedRows(), [censusId])

  const dismissImport = () => {
    setStoredImportJobId(null, accountId)
    setImportJobId(null)
  }

  return (
    <>
      <ImportProgress jobId={importJobId} onDismiss={dismissImport} />
      <Flex
        direction={{ base: 'column', md: 'row' }}
        justify='space-between'
        align={{ base: 'flex-start', md: 'flex-end' }}
        gap='4'
      >
        <Flex direction='column' gap='1'>
          {isCountKnown && <Text textStyle='body-strong'>{countText}</Text>}
          {!censusId && (
            <Flex align='center' gap='2' flexWrap='wrap'>
              <Text textStyle='body-sm' color='fg.subtle'>
                {sortText}
              </Text>
              {urlSort && (
                // Sort headers exist only in the desktop table, so on a phone the sort is cleared here.
                <Button size='xs' variant='outline' hideFrom='md' onClick={clearSort}>
                  {t('members.table.clear_sort', { defaultValue: 'Clear sort' })}
                </Button>
              )}
            </Flex>
          )}
        </Flex>
        <MembersHeaderActions />
      </Flex>
      <Card.Root ref={openMember.openRow.listRef} tabIndex={-1} variant='frame' selectable focusTarget>
        <Card.Header data-selected={selectedRows.length > 0 || undefined}>
          {selectedRows.length > 0 ? (
            <MemberBulkActions
              onDelete={openDeleteSelected}
              onAddToGroup={onOpenAddToGroup}
              onAddToCensus={onOpenAddToCensus}
            />
          ) : (
            <MemberFilters onDeleteAll={openDeleteAll} searchable={!censusId} searchLocked={openMember.hasChanges} />
          )}
        </Card.Header>
        {layout.current ? (
          <Box p='4'>
            <Checkbox.Root
              mb='3'
              checked={allVisibleSelected ? true : someSelected ? 'indeterminate' : false}
              onCheckedChange={({ checked }) => toggleAll(checked === true)}
              disabled={isPlaceholderData}
            >
              <Checkbox.HiddenInput />
              <Checkbox.Control />
              <Checkbox.Label>{t('members.table.select_all', { defaultValue: 'Select all' })}</Checkbox.Label>
            </Checkbox.Root>
            <MembersCardList openMember={openMember} />
            <Box pt='4'>
              <RoutedPaginatedTableFooter rowsPerPage={false} summary={<MembersRangeSummary />} />
            </Box>
          </Box>
        ) : (
          <Table.ScrollArea>
            <Table.Root variant='outline' rowStates>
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
                  {SORTABLE_COLUMNS.map((field) =>
                    censusId ? (
                      <Table.ColumnHeader key={field}>{sortLabels[field]}</Table.ColumnHeader>
                    ) : (
                      <SortableColumnHeader
                        key={field}
                        label={sortLabels[field]}
                        field={field}
                        sort={activeSort}
                        onToggleSort={toggleSort}
                      />
                    )
                  )}
                  <Table.ColumnHeader width='table.action' />
                </Table.Row>
              </Table.Header>
              <MembersList openMember={openMember} />
              <Table.Caption p='4'>
                <RoutedPaginatedTableFooter rowsPerPage={false} summary={<MembersRangeSummary />} />
              </Table.Caption>
            </Table.Root>
          </Table.ScrollArea>
        )}
      </Card.Root>
      <DiscardChangesDialog
        blocker={openMember.blocker}
        hasChanges={openMember.hasChanges}
        isSubmitting={openMember.isSubmitting}
        onDiscard={openMember.closeOpen}
      />
      <DeleteMemberModal
        isOpen={isDeleteModalOpen}
        onClose={() => setDeleteModalOpen(false)}
        mode={deleteMode}
        onDeleted={(deleted) => {
          const { openId, closeOpen } = openMember
          if (openId && (deleted === 'all' || deleted.includes(openId))) closeOpen()
        }}
      />
      <AddMembersToGroupDrawer isOpen={isAddToGroupOpen} onClose={onAddToGroupClose} />
      <AddMembersToCensusDrawer isOpen={isAddToCensusOpen} onClose={onAddToCensusClose} />
    </>
  )
}

export default MembersTable
