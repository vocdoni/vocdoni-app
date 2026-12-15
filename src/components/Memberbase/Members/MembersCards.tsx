import { Stack } from '@chakra-ui/react'
import { useTable } from '../TableProvider'
import MemberCard from './MemberCard'
import { MemberExpandButton, MembersLoading, placeholderRowsStyle, useOpenMember } from './MembersShared'
import { EmptyMembersMessage } from './MembersEmpty'

export const MembersCardList = () => {
  const { data = [], isFetching, isUpdatingRows, isPlaceholderData } = useTable()
  const { openId, toggleOpen } = useOpenMember()

  if (!data.length) return isFetching ? <MembersLoading /> : <EmptyMembersMessage />

  return (
    <Stack gap='3' {...placeholderRowsStyle(isUpdatingRows, isPlaceholderData)}>
      {data.map((member) => (
        <MemberCard
          key={member.id}
          member={member}
          actions={
            <MemberExpandButton member={member} open={openId === member.id} onToggle={() => toggleOpen(member.id)} />
          }
        />
      ))}
    </Stack>
  )
}
