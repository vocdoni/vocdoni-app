import { Button, Checkbox, Flex, Icon, Table } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { ChevronDownIcon, ChevronUpIcon } from '~theme/icons'
import { Member, MemberSort, MemberSortField, SortOrder } from '~src/queries/members'
import { TableColumn, useTable } from '../TableProvider'
import { maskIfNeeded } from './maskIfNeeded'
import { memberAlias } from './memberAlias'
import { MemberActions } from './index'
import { EmptyMembersMessage } from './MembersEmpty'
import { MembersLoading } from './MembersCards'

export type MembersListProps = {
  openDeleteSelected: (member: Member) => void
  onAddToGroup: (member: Member) => void
  onAddToCensus: (member: Member) => void
}

type MemberTableItemProps = {
  member: Member
  openDeleteSelected: () => void
  onAddToGroup: () => void
  onAddToCensus: () => void
}

export const MembersList = ({ openDeleteSelected, onAddToGroup, onAddToCensus }: MembersListProps) => {
  const { data = [], isFetching, isUpdatingRows, isPlaceholderData } = useTable()

  return (
    <Table.Body {...placeholderRowsStyle(isUpdatingRows, isPlaceholderData)}>
      {!data.length && isFetching && <MembersLoadingRow />}
      {!data.length && !isFetching && <EmptyMembers />}
      {data.map((member) => (
        <MemberTableItem
          key={member.id}
          member={member}
          openDeleteSelected={() => openDeleteSelected(member)}
          onAddToGroup={() => onAddToGroup(member)}
          onAddToCensus={() => onAddToCensus(member)}
        />
      ))}
    </Table.Body>
  )
}

// Rows a fetch will replace stay in place but faded. Only placeholder rows (another page, sort or
// search) are `inert`: a same-key refetch can land while a row's menu or edit drawer, rendered
// inside this container, is open. Select-all sits outside and is disabled instead.
export const placeholderRowsStyle = (isUpdatingRows: boolean, isPlaceholderData: boolean) => ({
  'aria-busy': isUpdatingRows || undefined,
  inert: isPlaceholderData || undefined,
  opacity: isUpdatingRows ? ('dimmed' as const) : ('[1]' as const),
  transition: '[opacity 0.15s ease-out]' as const,
})

const MembersLoadingRow = () => {
  const { columns } = useTable()

  return (
    <Table.Row>
      <Table.Cell colSpan={columns.filter((c) => c.visible).length + 2}>
        <MembersLoading />
      </Table.Cell>
    </Table.Row>
  )
}

const EmptyMembers = () => {
  const { columns } = useTable()

  return (
    <Table.Row>
      <Table.Cell colSpan={columns.filter((c) => c.visible).length + 2}>
        <EmptyMembersMessage />
      </Table.Cell>
    </Table.Row>
  )
}

// The caret for the active direction is drawn at full strength, the other one stays faint.
const sortCaretStyle = (active: boolean) =>
  active ? ({ color: 'fg' } as const) : ({ color: 'fg.muted', opacity: 'dimmed' } as const)

const ARIA_SORT: Record<SortOrder, 'ascending' | 'descending'> = { asc: 'ascending', desc: 'descending' }

type SortableColumnHeaderProps = {
  column: TableColumn
  field: MemberSortField
  // The active sort, the default one included when the URL has none.
  sort: MemberSort
  onToggleSort: (field: MemberSortField) => void
}

export const SortableColumnHeader = ({ column, field, sort, onToggleSort }: SortableColumnHeaderProps) => {
  const { t } = useTranslation()
  const order = sort.sortBy === field ? sort.sortOrder : null
  return (
    // aria-sort goes on the active column only, as the ARIA spec recommends.
    <Table.ColumnHeader aria-sort={order ? ARIA_SORT[order] : undefined}>
      <Button
        variant='plain'
        size='sm'
        px='0'
        h='auto'
        minW='0'
        fontWeight='[inherit]'
        color='[inherit]'
        gap='1'
        onClick={() => onToggleSort(field)}
        title={t('members.table.sort_by', { defaultValue: 'Sort by {{column}}', column: column.label })}
      >
        {column.label}
        <Flex direction='column' aria-hidden gap='0' lineHeight='[0]' ms='0.5'>
          <Icon as={ChevronUpIcon} boxSize='icon.sm' mb='[-5px]' {...sortCaretStyle(order === 'asc')} />
          <Icon as={ChevronDownIcon} boxSize='icon.sm' mt='[-5px]' {...sortCaretStyle(order === 'desc')} />
        </Flex>
      </Button>
    </Table.ColumnHeader>
  )
}

const MemberTableItem = ({ member, openDeleteSelected, onAddToGroup, onAddToCensus }: MemberTableItemProps) => {
  const { t } = useTranslation()
  const { isSelected, toggleOne, columns } = useTable()
  const alias = memberAlias(member) || t('members.table.this_member', { defaultValue: 'this member' })

  return (
    <Table.Row>
      {/* ph-no-capture: the checkbox's aria-label carries the member's name, which autocapture would keep. */}
      <Table.Cell className='ph-no-capture'>
        <Checkbox.Root
          checked={isSelected(member.id)}
          onCheckedChange={({ checked }) => toggleOne(member.id, checked === true)}
        >
          <Checkbox.HiddenInput
            aria-label={t('members.table.select_member', { defaultValue: 'Select {{name}}', name: alias })}
          />
          <Checkbox.Control />
        </Checkbox.Root>
      </Table.Cell>
      {columns
        .filter((column) => column.visible)
        .map((column) => (
          // ph-no-capture: member data is never recorded in session replays
          <Table.Cell key={column.id} className='ph-no-capture'>
            {maskIfNeeded(column.id, member[column.id])}
          </Table.Cell>
        ))}
      <Table.Cell>
        <MemberActions
          member={member}
          onDelete={openDeleteSelected}
          onAddToGroup={onAddToGroup}
          onAddToCensus={onAddToCensus}
        />
      </Table.Cell>
    </Table.Row>
  )
}
