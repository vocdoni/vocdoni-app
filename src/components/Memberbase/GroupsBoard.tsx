import { Button, Flex, Icon, SimpleGrid, Text, useDisclosure } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { DashboardBox } from '~components/Dashboard/Contents'
import { CloseButton } from '~components/ui/CloseButton'
import { EmptyState } from '~components/ui/EmptyState'
import { ListStateAlert } from '~components/ui/ListStateAlert'
import { ListLoader } from '~components/ui/Loader'
import { useGroups } from '~src/queries/groups'
import { UsersIcon } from '~theme/icons'
import { GroupCard } from './Groups/GroupCard'

const GroupsInfo = () => {
  const { t } = useTranslation()
  const { open: isOpen, onClose } = useDisclosure({ defaultOpen: true })

  if (!isOpen) return null

  return (
    <DashboardBox size='md' position='relative' flexDirection='column' display='flex' gap='2'>
      <CloseButton onClick={onClose} position='absolute' top='2' right='2' colorPalette='gray' size='sm' />
      <Flex flexDirection='row' gap='4'>
        <Icon as={UsersIcon} boxSize='icon.lg' />
        <Flex flexDirection='column' gap='4'>
          <Text textStyle='body' fontWeight='bold'>
            {t('groups_board.info.title', { defaultValue: 'About Groups' })}
          </Text>
          <Text fontSize='sm' lineHeight='shorter'>
            {t('groups_board.info.description', {
              defaultValue:
                'Groups are collections of members within your memberbase that can be used to create censuses for voting processes.',
            })}
          </Text>
          <Text fontSize='sm' lineHeight='shorter'>
            {t('groups_board.info.extra', {
              defaultValue:
                'When you initiate a vote, a census is created as a time-specific snapshot of the group. Any subsequent changes to the group will not affect existing censuses, but will be reflected in future voting processes.',
            })}
          </Text>
        </Flex>
      </Flex>
    </DashboardBox>
  )
}

const GroupsBoard = () => {
  const { t } = useTranslation()
  const { data: groups, isLoading, error, isFetched, fetchNextPage, hasNextPage, isFetchingNextPage } = useGroups()
  const hasError = !!error && !isLoading
  const noGroups = isFetched && (!groups || groups.length === 0) && !isLoading && !hasError

  return (
    <>
      {isLoading && <ListLoader />}
      <ListStateAlert
        show={hasError}
        title={t('groups_board.load_error', { defaultValue: 'Unable to load groups' })}
        error={error}
      />
      {noGroups && (
        <EmptyState
          size='lg'
          title={t('groups_board.no_groups', { defaultValue: 'No groups found' })}
          description={t('groups_board.create_group', { defaultValue: 'Create a new group to get started.' })}
        />
      )}
      {!hasError && !isLoading && groups && groups.length > 0 && (
        <SimpleGrid columns={{ base: 1, md: 2, lg: 3 }} gap='4'>
          {groups.map((group) => (
            <GroupCard key={group.id} group={group} />
          ))}
        </SimpleGrid>
      )}
      {hasNextPage && !hasError && !isLoading && groups && groups.length > 0 && (
        <Button
          mt='4'
          alignSelf='center'
          onClick={() => fetchNextPage()}
          loading={isFetchingNextPage}
          variant='outline'
        >
          {t('groups_board.load_more', { defaultValue: 'Load more' })}
        </Button>
      )}
    </>
  )
}

const Groups = () => {
  return (
    <Flex direction='column' gap='4'>
      <GroupsInfo />
      <GroupsBoard />
    </Flex>
  )
}

export default Groups
