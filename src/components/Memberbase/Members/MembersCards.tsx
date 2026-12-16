import { Stack } from '@chakra-ui/react'
import { useRef } from 'react'
import { Member } from '~src/queries/members'
import { useTable } from '../TableProvider'
import MemberCard from './MemberCard'
import { MemberDetailForm } from './MemberRowDetail'
import { MemberExpandButton, MembersLoading, OpenMember, OpenRow, placeholderRowsStyle } from './MembersShared'
import { EmptyMembersMessage } from './MembersEmpty'

export const MembersCardList = ({ openMember }: { openMember: OpenMember }) => {
  const { data = [], isFetching, isUpdatingRows, isPlaceholderData } = useTable()
  const { openId, toggleOpen, closeOpen, deleteOpen, openRow } = openMember

  if (!data.length) return isFetching ? <MembersLoading /> : <EmptyMembersMessage />

  return (
    <Stack gap='3' data-fades-busy {...placeholderRowsStyle(isUpdatingRows, isPlaceholderData)}>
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
