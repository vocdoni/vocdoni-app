import { Button, Checkbox, Flex, Icon, Link, Table, Text } from '@chakra-ui/react'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDownIcon, ChevronUpIcon } from '~theme/icons'
import { Member, MemberSort, MemberSortField, SortOrder } from '~src/queries/members'
import { useTable } from '../TableProvider'
import { EmptyMembersMessage } from './MembersEmpty'
import { IncompleteEmail } from './IncompleteEmail'
import { isIncompleteEmail } from './incompleteEmail'
import { memberAlias } from './memberAlias'
import { MemberLabelTags } from './MemberLabelTags'
import { MemberRowDetail } from './MemberRowDetail'
import {
  COLUMN_COUNT,
  MemberExpandButton,
  MembersLoading,
  OpenMember,
  OpenRow,
  placeholderRowsStyle,
} from './MembersShared'

type MemberTableItemProps = {
  member: Member
  open: boolean
  onToggle: () => void
  onClose: () => void
  onDelete: () => void
  openRow: OpenRow
}

export const MembersList = ({ openMember }: { openMember: OpenMember }) => {
  const { data = [], isFetching, isUpdatingRows, isPlaceholderData } = useTable()
  const { openId, toggleOpen, closeOpen, deleteOpen, openRow } = openMember

  return (
    <Table.Body data-fades-busy {...placeholderRowsStyle(isUpdatingRows, isPlaceholderData)}>
      {!data.length && isFetching && <MembersLoadingRow />}
      {!data.length && !isFetching && <EmptyMembers />}
      {data.map((member) => (
        <MemberTableItem
          key={member.id}
          member={member}
          open={openId === member.id}
          onToggle={() => toggleOpen(member.id)}
          onClose={closeOpen}
          onDelete={deleteOpen}
          openRow={openRow}
        />
      ))}
    </Table.Body>
  )
}

const MembersLoadingRow = () => (
  <Table.Row>
    <Table.Cell colSpan={COLUMN_COUNT}>
      <MembersLoading />
    </Table.Cell>
  </Table.Row>
)

const EmptyMembers = () => (
  <Table.Row>
    <Table.Cell colSpan={COLUMN_COUNT}>
      <EmptyMembersMessage />
    </Table.Cell>
  </Table.Row>
)

// The caret for the active direction is drawn at full strength, the other one stays faint.
const sortCaretStyle = (active: boolean) =>
  active ? ({ color: 'fg' } as const) : ({ color: 'fg.muted', opacity: 'dimmed' } as const)

const ARIA_SORT: Record<SortOrder, 'ascending' | 'descending'> = { asc: 'ascending', desc: 'descending' }

type SortableColumnHeaderProps = {
  label: string
  field: MemberSortField
  // The active sort, the default one included when the URL has none.
  sort: MemberSort
  onToggleSort: (field: MemberSortField) => void
}

export const SortableColumnHeader = ({ label, field, sort, onToggleSort }: SortableColumnHeaderProps) => {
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
        title={t('members.table.sort_by', { defaultValue: 'Sort by {{column}}', column: label })}
      >
        {label}
        <Flex direction='column' aria-hidden gap='0' lineHeight='[0]' ms='0.5'>
          <Icon as={ChevronUpIcon} boxSize='icon.sm' mb='[-5px]' {...sortCaretStyle(order === 'asc')} />
          <Icon as={ChevronDownIcon} boxSize='icon.sm' mt='[-5px]' {...sortCaretStyle(order === 'desc')} />
        </Flex>
      </Button>
    </Table.ColumnHeader>
  )
}

const MemberTableItem = ({ member, open, onToggle, onClose, onDelete, openRow }: MemberTableItemProps) => {
  const { t } = useTranslation()
  const { isSelected, toggleOne } = useTable()
  const alias = memberAlias(member) || t('members.table.this_member', { defaultValue: 'this member' })
  const expandRef = useRef<HTMLButtonElement>(null)
  // Closing hands focus back to the button that opened the row
  const closeRow = () => {
    onClose()
    expandRef.current?.focus()
  }

  return (
    <>
      <Table.Row aria-selected={isSelected(member.id)} data-current={open || undefined}>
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
        <Table.Cell className='ph-no-capture'>
          <Text textStyle='figure' color='fg.muted'>
            {member.memberNumber}
          </Text>
        </Table.Cell>
        <Table.Cell className='ph-no-capture'>
          <Link asChild variant='title' textStyle='body-strong'>
            {/* Without a first name, the alias names the button, so the surname is not shown twice. */}
            <button type='button' aria-expanded={open} aria-label={member.name ? undefined : alias} onClick={onToggle}>
              {member.name || (
                <Text as='span' color='fg.subtle'>
                  {t('members.table.no_name', { defaultValue: 'No first name' })}
                </Text>
              )}
            </button>
          </Link>
        </Table.Cell>
        <Table.Cell className='ph-no-capture'>
          <Text textStyle='body-strong'>{member.surname}</Text>
        </Table.Cell>
        <Table.Cell className='ph-no-capture'>
          {member.email ? (
            isIncompleteEmail(member.email) ? (
              <IncompleteEmail email={member.email} />
            ) : (
              <Text textStyle='body-sm' color='fg.muted' truncate>
                {member.email}
              </Text>
            )
          ) : (
            <Text textStyle='body-sm' color='fg.subtle'>
              {member.phone
                ? t('members.table.no_email', { defaultValue: 'No email' })
                : t('members.table.no_contact', { defaultValue: 'No email or mobile' })}
            </Text>
          )}
        </Table.Cell>
        <Table.Cell className='ph-no-capture'>
          <MemberLabelTags member={member} />
        </Table.Cell>
        <Table.Cell width='table.action' className='ph-no-capture'>
          <MemberExpandButton ref={expandRef} member={member} open={open} onToggle={onToggle} />
        </Table.Cell>
      </Table.Row>
      {open && (
        <MemberRowDetail
          member={member}
          onClose={closeRow}
          onDeleted={onDelete}
          actionRef={openRow.actionRef}
          onEditsChange={openRow.onEditsChange}
        />
      )}
    </>
  )
}
