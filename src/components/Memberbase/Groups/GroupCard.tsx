import { Button, Card, Flex, Heading, Icon, Text, useDisclosure } from '@chakra-ui/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Group } from '~src/queries/groups'
import { CalendarIcon, UsersIcon, VoteIcon } from '~theme/icons'
import { DeleteGroupModal } from './DeleteGroupModal'
import { EditGroupDrawer } from './EditGroupDrawer'
import { GroupActions } from './GroupActions'
import { useGroupDisplay, useNavigateToVote } from './hooks'
import { ViewMembersDrawer } from './ViewMembersDrawer'

type GroupCardProps = {
  group: Group
}

export const GroupCard = ({ group }: GroupCardProps) => {
  const { t } = useTranslation()
  const navigateToVote = useNavigateToVote()
  const { open: isMembersDrawerOpen, onOpen: onMembersDrawerOpen, onClose: onMembersDrawerClose } = useDisclosure()
  const { open: isEditDrawerOpen, onOpen: onEditDrawerOpen, onClose: onEditDrawerClose } = useDisclosure()
  const [isDeleteModalOpen, setDeleteModalOpen] = useState(false)
  const { displayTitle, displayDescription } = useGroupDisplay(group)

  return (
    <>
      <Card.Root variant='outline' p='4'>
        <Card.Header p='0'>
          <Flex justify='space-between' align='center'>
            <Heading size='md'>{displayTitle}</Heading>
            <GroupActions
              group={group}
              onMembersDrawerOpen={onMembersDrawerOpen}
              onEditDrawerOpen={onEditDrawerOpen}
              onDeleteModalOpen={() => setDeleteModalOpen(true)}
            />
          </Flex>
        </Card.Header>
        <Card.Body p='0'>
          <Flex direction='column' gap='2'>
            <Flex align='center' gap='2'>
              <Icon as={CalendarIcon} boxSize='icon.sm' />
              <Text color='fg.muted' textStyle='body-sm'>
                {t('group.created_on', {
                  defaultValue: 'Created {{date}}',
                  date: new Date(group.createdAt).toLocaleDateString(undefined, {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  }),
                })}
              </Text>
            </Flex>
            <Flex align='center' gap='2'>
              <Icon as={UsersIcon} boxSize='icon.sm' />
              <Button variant='text-link' onClick={onMembersDrawerOpen}>
                {t('group.members', {
                  defaultValue: '{{count}} member',
                  defaultValue_other: '{{count}} members',
                  count: group.membersCount || 0,
                })}
              </Button>
            </Flex>
            <Text textStyle='body-sm' color='fg.muted'>
              {displayDescription}
            </Text>
          </Flex>
        </Card.Body>
        <Card.Footer px='0' pb='0' mt='3'>
          <Button w='full' size='xs' variant='outline' onClick={() => navigateToVote(group.id)}>
            <Icon boxSize='icon.sm' as={VoteIcon} />
            {t('group.create_vote', { defaultValue: 'Create a Vote' })}
          </Button>
        </Card.Footer>
      </Card.Root>
      <ViewMembersDrawer
        group={group}
        isOpen={isMembersDrawerOpen}
        onClose={onMembersDrawerClose}
        onEditDrawerOpen={onEditDrawerOpen}
        openDeleteModal={() => setDeleteModalOpen(true)}
      />
      <EditGroupDrawer group={group} isOpen={isEditDrawerOpen} onClose={onEditDrawerClose} />
      <DeleteGroupModal group={group} isOpen={isDeleteModalOpen} onClose={() => setDeleteModalOpen(false)} />
    </>
  )
}
