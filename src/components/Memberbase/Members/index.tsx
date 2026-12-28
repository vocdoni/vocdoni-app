import { Box, Button, Card, Checkbox, Flex, Table, Text, useDisclosure } from '@chakra-ui/react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate, useOutletContext, useSearchParams } from 'react-router'
import { useOrganization, useRoutedPagination } from '@vocdoni/react-components'
import RoutedPaginatedTableFooter from '~components/Pagination/PaginatedTableFooter'
import {
  DEFAULT_MEMBER_SORT,
  type MemberFilter,
  MemberSortField,
  nextMemberSort,
  parseMemberSort,
  useMembersSummary,
} from '~src/queries/members'
import { EmptyState } from '~components/ui/EmptyState'
import { useTableAsCards } from '~components/ui/useTableAsCards'
import { useAuth } from '~components/Auth/useAuth'
import { ImportProgress } from '../Import/ImportProgress'
import { ImportViewUndo } from '../Import/ImportUndo'
import { useImportJob } from '../Import/useImportJob'
import { getStoredImportJobId, readAccountId, setStoredImportJobId } from '../importJobStorage'
import type { AddMemberState } from '../membersHandoff'
import { useTable } from '../TableProvider'
import { AddMembersToCensusDialog } from './AddMembersToCensusDialog'
import { hasMemberDraft } from './memberDraft'
import { DeleteMemberModal, DeleteModes } from './DeleteMembersDialog'
import { NewCensusDialog } from './NewCensusDialog'
import { MemberFilters } from './MembersToolbar'
import { MemberBulkActions } from './SelectionBar'
import { useBulkSelection } from './useBulkSelection'
import { MembersList, SortableColumnHeader } from './MembersTableView'
import { MembersCardList } from './MembersCards'
import {
  useCensusParam,
  useGoToFirstPage,
  useImportId,
  useMemberFilters,
  useReviewView,
  writeMemberSort,
} from './membersNavigation'
import { MembersRangeSummary } from './MembersFooter'
import { AddMembersMenu } from './MembersHeaderActions'
import { DiscardChangesDialog, NEW_MEMBER, useOpenMember } from './MembersShared'
import { ViewHeader } from './ViewHeader'
import { type MemberbaseTabsContext } from '..'

const SORTABLE_COLUMNS: MemberSortField[] = ['memberNumber', 'name', 'surname', 'email']

const MembersTable = () => {
  const { t } = useTranslation()
  const [deleteMode, setDeleteMode] = useState<DeleteModes>(DeleteModes.SELECTED)
  const [isDeleteModalOpen, setDeleteModalOpen] = useState(false)
  const { open: isNewCensusOpen, onOpen: onOpenNewCensus, onClose: onNewCensusClose } = useDisclosure()
  const { open: isAddMembersOpen, onOpen: onOpenAddMembers, onClose: onCloseAddMembers } = useDisclosure()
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
  const addTrigger = useRef<HTMLButtonElement>(null)
  // Closing the new row swaps the toolbar for the empty state, which mounts another add button: the focus follows it.
  // Not when another member took the slot: its own row has the focus then.
  const wasNewOpen = useRef(false)
  useEffect(() => {
    if (wasNewOpen.current && !openMember.isNewOpen && openMember.openId === null) addTrigger.current?.focus()
    wasNewOpen.current = openMember.isNewOpen
  }, [openMember.isNewOpen, openMember.openId])
  const location = useLocation()
  const navigate = useNavigate()
  const { organization } = useOrganization()
  const { currentAddress } = useAuth()
  const accountId = readAccountId(currentAddress)
  const [importJobId, setImportJobId] = useState(() => getStoredImportJobId(accountId))
  const importJob = useImportJob(importJobId)
  useEffect(() => {
    setImportJobId(getStoredImportJobId(accountId))
  }, [accountId])
  const { debouncedSearch } = useOutletContext<MemberbaseTabsContext>()
  // The size of the list on screen: the census, else the whole memberbase.
  const { censusId } = useCensusParam()
  // A member refused for lack of voter places reopens in the new row, to be sent again
  const address = organization?.address
  // Not in an import's or the review's view, where the add menu is hidden: the draft stays until the list opens it
  const importId = useImportId()
  const isReview = useReviewView()
  const draftOpens = !importId && !isReview
  useEffect(() => {
    if (address && draftOpens && hasMemberDraft(address, censusId)) openMember.openNew()
  }, [address, censusId, draftOpens])
  // The import page's "Add one member" card asks for the new row on arrival, once: a reload must not reopen it
  const asksToAdd = Boolean((location.state as AddMemberState | null)?.addMember)
  useEffect(() => {
    if (!asksToAdd) return
    openMember.openNew()
    navigate(`${location.pathname}${location.search}`, { replace: true, state: null })
  }, [asksToAdd])
  const { data: summary } = useMembersSummary({ groupId: censusId ?? undefined })
  const total = summary?.total
  const { labels, conditions, isFiltered } = useMemberFilters()
  const searching = !!debouncedSearch || isFiltered || !!importId
  const listFilter: MemberFilter = {
    labels,
    conditions,
    groupId: censusId ?? undefined,
    search: debouncedSearch,
    importId: importId ?? undefined,
  }
  const selection = useBulkSelection(listFilter)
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
  // An empty census or organization gets its own message in place of the table, once its members have loaded. A
  // filter that matches nobody is not empty: that case is the table's own empty state. The new member row needs
  // the list to sit in, so it does not show the message.
  const isEmptyList = isCountKnown && count === 0 && !searching && !openMember.isNewOpen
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
    // The whole list selected, with no filter: delete-all takes every member without resolving their ids
    setDeleteMode(selection.allMatching && selection.unfiltered ? DeleteModes.ALL : DeleteModes.SELECTED)
    setDeleteModalOpen(true)
  }

  const openDeleteAll = () => {
    setDeleteMode(DeleteModes.ALL)
    setDeleteModalOpen(true)
  }

  const clearSort = () => goToFirstPage((params) => writeMemberSort(params, null))

  // The selection belongs to the rows on screen: a census or filter change shows other rows.
  useEffect(
    () => resetSelectedRows(),
    [censusId, labels.join(), conditions.join(), debouncedSearch, importId, searchParams.get('limit')]
  )

  const dismissImport = () => {
    setStoredImportJobId(null, accountId)
    setImportJobId(null)
  }

  return (
    <>
      <ImportProgress jobId={importJobId} job={importJob} onDismiss={dismissImport} />
      <ViewHeader
        count={
          isCountKnown && (
            <Text textStyle='body-sm' color='fg.subtle'>
              {countText}
            </Text>
          )
        }
        actions={
          importId && (
            <ImportViewUndo
              key={importId}
              importId={importId}
              onDone={() => goToFirstPage((params) => params.delete('import'))}
            />
          )
        }
      >
        <Flex align='center' gap='2' flexWrap='wrap' hideFrom='md'>
          <Text textStyle='body-sm' color='fg.subtle'>
            {sortText}
          </Text>
          {urlSort && (
            // Sort headers exist only in the desktop table, so on a phone the sort is cleared here.
            <Button size='xs' variant='outline' onClick={clearSort}>
              {t('members.table.clear_sort', { defaultValue: 'Clear sort' })}
            </Button>
          )}
        </Flex>
      </ViewHeader>
      <Card.Root ref={openMember.openRow.listRef} tabIndex={-1} variant='frame' selectable focusTarget>
        {!isEmptyList && (
          <Card.Header data-selected={selectedRows.length > 0 || undefined}>
            {selectedRows.length > 0 ? (
              <MemberBulkActions selection={selection} onDelete={openDeleteSelected} onNewCensus={onOpenNewCensus} />
            ) : (
              <Flex justify='space-between' align='center' gap='2' flexWrap={{ base: 'wrap', md: 'nowrap' }}>
                <MemberFilters
                  onDeleteAll={censusId || searching ? undefined : openDeleteAll}
                  searchLocked={openMember.hasChanges}
                />
                {/* An import's view lists the members it added, so a member added here would not show in it */}
                {!importId && (
                  <AddMembersMenu
                    size='sm'
                    onAddOne={openMember.openNew}
                    onPickFromAll={censusId ? onOpenAddMembers : undefined}
                    triggerRef={addTrigger}
                  />
                )}
              </Flex>
            )}
          </Card.Header>
        )}
        {isEmptyList ? (
          <Card.Body px='6'>
            {censusId ? (
              <EmptyState
                size='lg'
                title={t('members.censuses.empty_census', { defaultValue: 'This census has no members yet.' })}
              >
                <AddMembersMenu
                  onAddOne={openMember.openNew}
                  onPickFromAll={onOpenAddMembers}
                  triggerRef={addTrigger}
                />
              </EmptyState>
            ) : (
              // data-testid: the e2e import flow waits for the empty list by its structure, not by its copy
              <EmptyState
                data-testid='members-empty'
                size='lg'
                title={t('members.empty.first_title', { defaultValue: 'You have no members yet' })}
                // A pending job covers a lost poll too: the import may still land, so the empty state says so
                description={
                  importJob.pending
                    ? t('members.empty.first_importing', {
                        defaultValue: 'Your members will show here once the import ends.',
                      })
                    : t('members.empty.first_description', {
                        defaultValue: 'Import your list or add them one by one.',
                      })
                }
              >
                <AddMembersMenu onAddOne={openMember.openNew} triggerRef={addTrigger} />
              </EmptyState>
            )}
          </Card.Body>
        ) : layout.current ? (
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
            <MembersCardList openMember={openMember} addTrigger={addTrigger} narrowed={searching} />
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
                  {SORTABLE_COLUMNS.map((field) => (
                    <SortableColumnHeader
                      key={field}
                      label={sortLabels[field]}
                      field={field}
                      sort={activeSort}
                      onToggleSort={toggleSort}
                    />
                  ))}
                  <Table.ColumnHeader>{t('members.fields.labels', { defaultValue: 'Labels' })}</Table.ColumnHeader>
                  <Table.ColumnHeader width='table.action' />
                </Table.Row>
              </Table.Header>
              <MembersList openMember={openMember} addTrigger={addTrigger} narrowed={searching} />
              <Table.Caption>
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
        selection={selection}
        onDeleted={(deleted) => {
          const { openId, closeOpen } = openMember
          if (openId && openId !== NEW_MEMBER && (deleted === 'all' || deleted.includes(openId))) closeOpen()
        }}
      />
      <NewCensusDialog isOpen={isNewCensusOpen} onClose={onNewCensusClose} selection={selection} />
      {isAddMembersOpen && <AddMembersToCensusDialog onClose={onCloseAddMembers} />}
    </>
  )
}

export default MembersTable
