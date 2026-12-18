import { Box, Button, Flex, Icon, Link, Text } from '@chakra-ui/react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CloseButton } from '~components/ui/CloseButton'
import { ConfirmDialog } from '~components/ui/ConfirmDialog'
import { ResponsiveMenu, type ResponsiveMenuItem } from '~components/ui/ResponsiveMenu'
import { Tooltip } from '~components/ui/Tooltip'
import { type Group, useAllGroups } from '~src/queries/groups'
import { useCensusVotes, useVoteTitle } from '~src/queries/votes'
import { ChevronDownIcon, DeleteIcon } from '~theme/icons'
import { inProgressVotes } from '../censusVotes'
import { useTable } from '../TableProvider'
import { BulkLabelsPopover } from './BulkLabelsPopover'
import { BulkSelectionNotice } from './BulkSelectionNotice'
import { useCensusParam, useGoToFirstPage } from './membersNavigation'
import { type BulkSelection } from './useBulkSelection'
import { useCensusMemberWrites } from './useCensusMemberWrites'

type RemoveFromCensusDialogProps = {
  census: Group
  loading: boolean
  onCancel: () => void
  onConfirm: () => void
}

// Mounted only while a removal is confirmed, so the votes that use the census are read for this dialog alone.
const RemoveFromCensusDialog = ({ census, loading, onCancel, onConfirm }: RemoveFromCensusDialogProps) => {
  const { t } = useTranslation()
  const votes = useCensusVotes(census.id)
  const voteTitle = useVoteTitle()

  // Until the votes are read in full, the census's own vote count is the only sign of them.
  const removeWarning = (): string | undefined => {
    if (!votes.complete) {
      return census.censusIds.length > 0
        ? t('members.censuses.remove_confirm.warning', {
            defaultValue: 'Votes use this census: these members will no longer be able to vote in them.',
          })
        : undefined
    }
    // Only a vote still running loses members; a vote that has ended keeps its results.
    const inProgress = inProgressVotes(votes.rows)
    return inProgress.length
      ? t('members.censuses.remove_confirm.warning_live', {
          defaultValue:
            'Votes that have not ended use this census: these members will no longer be able to vote in them: {{votes}}.',
          votes: inProgress.map((row) => `"${voteTitle(row)}"`).join(', '),
        })
      : undefined
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={({ open }) => (!open ? onCancel() : undefined)}
      title={t('members.censuses.remove_confirm.title', {
        defaultValue: 'Remove from "{{name}}"?',
        name: census.title,
      })}
      description={t('members.censuses.remove_confirm.description', {
        defaultValue: 'The members stay in the members list and in the other censuses they are in.',
      })}
      warning={removeWarning()}
      confirmText={t('members.censuses.remove_confirm.confirm', { defaultValue: 'Remove members' })}
      cancelText={t('memberbase.delete_member.cancel', { defaultValue: 'No, go back' })}
      loading={loading}
      onConfirm={onConfirm}
    />
  )
}

type MemberBulkActionsProps = {
  selection: BulkSelection
  onDelete: () => void
  onNewCensus: () => void
}

export const MemberBulkActions = ({ selection, onDelete, onNewCensus }: MemberBulkActionsProps) => {
  const { t } = useTranslation()
  const { resetSelectedRows, selectAllMatching, leftAllMatching } = useTable()
  const { censusId } = useCensusParam()
  const { data } = useAllGroups()
  const { isPending, addMembers, removeMembers } = useCensusMemberWrites()
  const goToFirstPage = useGoToFirstPage()
  const [confirmingRemove, setConfirmingRemove] = useState(false)
  const census = data?.censuses.find((group) => group.id === censusId)
  // Focus moves to the "All N are selected" line once the link that chose it is gone
  const allSelectedRef = useRef<HTMLParagraphElement>(null)
  const focusAllSelected = useRef(false)

  useEffect(() => {
    if (selection.allMatching && focusAllSelected.current) {
      allSelectedRef.current?.focus()
      focusAllSelected.current = false
    }
  }, [selection.allMatching])

  const selectAll = () => {
    focusAllSelected.current = true
    selectAllMatching()
  }

  // Narrowed by a search, import, label or condition, so the count names the filter; a census is named as one
  const narrowed = !!(
    selection.filter.search ||
    selection.filter.importId ||
    selection.filter.labels?.length ||
    selection.filter.conditions?.length
  )
  const selectAllLabel = narrowed
    ? t('members.table.select_all_matching', {
        defaultValue: 'Select all {{count, number}} that match',
        count: selection.matching,
      })
    : censusId
      ? t('members.table.select_all_census', {
          defaultValue: 'Select all {{count, number}} in this census',
          count: selection.matching,
        })
      : t('members.table.select_all_members', {
          defaultValue: 'Select all {{count, number}} members',
          count: selection.matching,
        })

  const clearLabel = t('members.table.clear_selection', { defaultValue: 'Clear selection' })
  const addToCensus = (census: Group) => addMembers(census, selection.ids, resetSelectedRows)
  // Removal leaves the list on page 1, so the page is not left empty.
  const removeFromCensus = (census: Group) =>
    removeMembers(census, selection.ids, () => {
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
      disabled: !selection.complete,
      onSelect: () => addToCensus(census),
    })),
    {
      value: 'new-census',
      label: t('members.censuses.new_item', { defaultValue: 'New census…' }),
      onSelect: onNewCensus,
    },
  ]

  return (
    <Flex gap='2' align='center' flexWrap='wrap' minH={{ lg: 'control.md' }}>
      <Text textStyle='body-strong'>
        {t('members.table.selected_short', {
          defaultValue: '{{count}} selected',
          count: selection.count,
        })}
      </Text>
      <Tooltip content={clearLabel}>
        <CloseButton size='xs' aria-label={clearLabel} onClick={resetSelectedRows} />
      </Tooltip>
      {selection.canSelectAll && (
        <Link asChild variant='row-action'>
          <button type='button' onClick={selectAll}>
            {selectAllLabel}
          </button>
        </Link>
      )}
      {selection.allMatching && (
        <Text ref={allSelectedRef} tabIndex={-1} textStyle='body-sm' color='fg.subtle'>
          {t('members.table.all_selected', {
            defaultValue: 'All {{count, number}} are selected.',
            count: selection.matching,
          })}
        </Text>
      )}
      {leftAllMatching && (
        <Text textStyle='body-sm' color='fg.subtle'>
          {t('members.table.left_all_selected', {
            defaultValue: 'Only the members on this page are selected now.',
          })}
        </Text>
      )}
      <Box flex='1' />
      <BulkSelectionNotice selection={selection} />
      {censusId ? (
        census && (
          <>
            <Button
              size='sm'
              variant='outline'
              disabled={isPending || !selection.complete}
              onClick={() => setConfirmingRemove(true)}
            >
              {t('members.censuses.remove', { defaultValue: 'Remove from census' })}
            </Button>
            {confirmingRemove && (
              <RemoveFromCensusDialog
                census={census}
                loading={isPending}
                onCancel={() => setConfirmingRemove(false)}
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
              <Button size='sm' variant='outline' disabled={selection.tooMany}>
                {t('members.censuses.add_to', { defaultValue: 'Add to a census' })}
                <Icon as={ChevronDownIcon} />
              </Button>
            }
            items={menuItems}
            onOpen={selection.requestIds}
          />
          <BulkLabelsPopover selection={selection} />
          <Button size='sm' variant='danger' onClick={() => onDelete()}>
            {t('members.table.bulk_delete', { defaultValue: 'Delete' })}
          </Button>
        </>
      )}
    </Flex>
  )
}
