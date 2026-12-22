import { Box, Stack } from '@chakra-ui/react'
import { type RefObject, useRef } from 'react'
import { Member } from '~src/queries/members'
import { useTable } from '../TableProvider'
import MemberCard from './MemberCard'
import { MemberNewCard } from './MemberNewRow'
import { MemberDetailForm } from './MemberRowDetail'
import { MemberExpandButton, MembersLoading, OpenMember, OpenRow, placeholderRowsStyle } from './MembersShared'
import { EmptyMembersMessage } from './MembersEmpty'

type MembersCardListProps = {
  openMember: OpenMember
  addTrigger: RefObject<HTMLButtonElement | null>
  // The list is searched or filtered, so a new member may not show in it
  narrowed: boolean
}

export const MembersCardList = ({ openMember, addTrigger, narrowed }: MembersCardListProps) => {
  const { data = [], isFetching, isUpdatingRows, isPlaceholderData } = useTable()
  const { openId, isNewOpen, toggleOpen, closeOpen, deleteOpen, openRow } = openMember

  if (!data.length && !isNewOpen) return isFetching ? <MembersLoading /> : <EmptyMembersMessage />

  return (
    <Stack gap='3'>
      {isNewOpen && (
        // Its own box: it fades with the cards while they refetch, but is never inert (see placeholderRowsStyle)
        <Box {...placeholderRowsStyle(isUpdatingRows, false)}>
          <MemberNewCard openMember={openMember} addTrigger={addTrigger} narrowed={narrowed} />
        </Box>
      )}
      {data.length > 0 && (
        <Stack gap='3' {...placeholderRowsStyle(isUpdatingRows, isPlaceholderData)}>
          {data.map((member) => (
            <MemberCardItem
              key={member.id}
              member={member}
              open={openId === member.id}
              onToggle={() => toggleOpen(member.id)}
              onClose={closeOpen}
              onDelete={deleteOpen}
              openRow={openRow}
            />
          ))}
        </Stack>
      )}
    </Stack>
  )
}

type MemberCardItemProps = {
  member: Member
  open: boolean
  onToggle: () => void
  onClose: () => void
  onDelete: () => void
  openRow: OpenRow
}

const MemberCardItem = ({ member, open, onToggle, onClose, onDelete, openRow }: MemberCardItemProps) => {
  const expandRef = useRef<HTMLButtonElement>(null)
  // Closing hands focus back to the button that opened the card
  const closeCard = () => {
    onClose()
    expandRef.current?.focus()
  }

  return (
    <MemberCard
      member={member}
      actions={<MemberExpandButton ref={expandRef} member={member} open={open} onToggle={onToggle} />}
    >
      {open && (
        <MemberDetailForm
          member={member}
          onClose={closeCard}
          onDeleted={onDelete}
          actionRef={openRow.actionRef}
          onEditsChange={openRow.onEditsChange}
        />
      )}
    </MemberCard>
  )
}
