import {
  HStack,
  Icon,
  IconButton,
  MenuContent,
  MenuItem,
  MenuPositioner,
  MenuRoot,
  MenuSeparator,
  MenuTrigger,
  Text,
} from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import type { Group } from '~src/queries/groups'
import { ClockIcon, DeleteIcon, EditIcon, MoreIcon, ViewIcon, VoteIcon } from '~theme/icons'
import { useNavigateToVote } from './hooks'

type GroupActionsProps = {
  group: Group
  onMembersDrawerOpen: () => void
  onEditDrawerOpen: () => void
  onDeleteModalOpen: () => void
}

export const GroupActions = ({
  group,
  onMembersDrawerOpen,
  onEditDrawerOpen,
  onDeleteModalOpen,
}: GroupActionsProps) => {
  const { t } = useTranslation()
  const navigateToVote = useNavigateToVote()

  return (
    <MenuRoot>
      <MenuTrigger asChild>
        <IconButton aria-label={t('actions.more', { defaultValue: 'More options' })} variant='ghost' size='sm'>
          <Icon as={MoreIcon} />
        </IconButton>
      </MenuTrigger>
      <MenuPositioner>
        <MenuContent minW='24' fontSize='sm'>
          {!group.isAutoGroup && (
            <MenuItem value='edit' onClick={onEditDrawerOpen}>
              <HStack gap='2'>
                <Icon as={EditIcon} />
                <Text as='span'>{t('actions.edit', { defaultValue: 'Edit' })}</Text>
              </HStack>
            </MenuItem>
          )}
          <MenuItem value='members' onClick={onMembersDrawerOpen}>
            <HStack gap='2'>
              <Icon as={ViewIcon} />
              <Text as='span'>{t('group.actions.view_members', { defaultValue: 'View Members' })}</Text>
            </HStack>
          </MenuItem>
          <MenuItem value='vote' onClick={() => navigateToVote(group.id)}>
            <HStack gap='2'>
              <Icon as={VoteIcon} />
              <Text as='span'>{t('group.actions.create_vote', { defaultValue: 'Create a Vote' })}</Text>
            </HStack>
          </MenuItem>
          <MenuItem value='history' disabled>
            <HStack gap='2'>
              <Icon as={ClockIcon} />
              <Text as='span'>{t('group.actions.history', { defaultValue: 'History' })}</Text>
            </HStack>
          </MenuItem>
          {!group.isAutoGroup && (
            <>
              <MenuSeparator />
              <MenuItem value='delete' color='danger.action' onClick={onDeleteModalOpen}>
                <HStack gap='2'>
                  <Icon as={DeleteIcon} />
                  <Text as='span'>{t('group.actions.delete_group', { defaultValue: 'Delete Group' })}</Text>
                </HStack>
              </MenuItem>
            </>
          )}
        </MenuContent>
      </MenuPositioner>
    </MenuRoot>
  )
}
