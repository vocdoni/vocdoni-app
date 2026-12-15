import { Flex, Stack } from '@chakra-ui/react'
import { InlineLoader } from '~components/ui/Loader'
import { useTable } from '../TableProvider'
import MemberCard from './MemberCard'
import { MembersListProps, placeholderRowsStyle } from './MembersTableView'
import { MemberActions } from './index'
import { EmptyMembersMessage } from './MembersEmpty'

export const MembersCardList = ({ openDeleteSelected, onAddToGroup, onAddToCensus }: MembersListProps) => {
  const { data = [], isFetching, isUpdatingRows, isPlaceholderData } = useTable()

  if (!data.length) return isFetching ? <MembersLoading /> : <EmptyMembersMessage />

  return (
    <Stack gap='3' {...placeholderRowsStyle(isUpdatingRows, isPlaceholderData)}>
      {data.map((member) => (
        <MemberCard
          key={member.id}
          member={member}
          actions={
            <MemberActions
              member={member}
              onDelete={() => openDeleteSelected(member)}
              onAddToGroup={() => onAddToGroup(member)}
              onAddToCensus={() => onAddToCensus(member)}
            />
          }
        />
      ))}
    </Stack>
  )
}

export const MembersLoading = () => (
  <Flex justify='center' align='center' height='[150px]'>
    <InlineLoader color='fg.muted' />
  </Flex>
)
