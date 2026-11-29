import { Avatar, Badge, Box, Flex, HStack, Icon, Text } from '@chakra-ui/react'
import { formatDistanceToNow } from 'date-fns'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '~components/ui/EmptyState'
import { ListStateAlert } from '~components/ui/ListStateAlert'
import { ListLoader } from '~components/ui/Loader'
import { AddIcon, AddUserIcon, MailIcon } from '~theme/icons'
import { InviteToTeamModal } from './Invite'
import { useAllUsers } from './Team/queries'
import { isActiveUser, type User } from './Team/types'
import { UserRowActions } from './Team/UserRowActions'

export { useAllUsers } from './Team/queries'

type UsersListProps = {
  users: User[]
}

const UsersEmpty = () => {
  const { t } = useTranslation()

  return (
    <EmptyState
      icon={AddUserIcon}
      title={t('team.only_one_member.title', { defaultValue: "You're the only team member of this organization" })}
      description={t('team.only_one_member.subtitle', {
        defaultValue: 'Add team members to collaborate on your organization',
      })}
      p='10'
      gap='6'
    >
      <InviteToTeamModal leftIcon={<Icon mr='2' as={AddIcon} />} whiteSpace='normal'>
        {t('team.only_one_member.add_team_member', { defaultValue: 'Add team member' })}
      </InviteToTeamModal>
    </EmptyState>
  )
}

const UsersList = ({ users }: UsersListProps) => {
  const { t } = useTranslation()

  return (
    <Flex direction='column'>
      {users.map((user, i) => {
        const isActive = isActiveUser(user)
        const name = isActive
          ? `${user.info.firstName} ${user.info.lastName}`
          : t('team.pending_invitation', { defaultValue: 'Invitation Pending' })
        const email = isActive ? user.info.email : user.email
        const avatarName = isActive && `${user.info.firstName} ${user.info.lastName}`

        return (
          <Flex alignItems='center' p='2' key={i}>
            <Avatar.Root>
              {!isActive ? <Avatar.Icon as={MailIcon} /> : <Avatar.Fallback name={avatarName} />}
            </Avatar.Root>
            <Box ml='3'>
              <HStack align='center'>
                <Text fontWeight='bold'>{name}</Text>
                <Badge variant='label'>{user.role}</Badge>
              </HStack>
              <Flex direction='column'>
                <Text textStyle='body-sm' color='fg.muted'>
                  {email}
                </Text>
                {user.expiration && (
                  <Text textStyle='caption' color='fg.muted'>
                    {t('team.expires_in', {
                      defaultValue: 'Expires in {{time}}',
                      time: formatDistanceToNow(new Date(user.expiration)),
                    })}
                  </Text>
                )}
              </Flex>
            </Box>
            <UserRowActions user={user} />
          </Flex>
        )
      })}
    </Flex>
  )
}

export const OrganizationUsers = () => {
  const { t } = useTranslation()
  const { users, isLoading, isError, error } = useAllUsers()
  const hasError = isError && !isLoading
  const isEmpty = users.length === 0 && !isLoading && !hasError

  if (isLoading) {
    return <ListLoader />
  }

  return (
    <>
      <ListStateAlert
        show={hasError}
        title={t('team.load_error', { defaultValue: 'Unable to load team members' })}
        error={error}
        fallback={t('team.load_error_description', { defaultValue: 'Please try again.' })}
      />
      {isEmpty && (
        <EmptyState
          size='lg'
          title={t('team.empty', { defaultValue: 'No team members found' })}
          description={t('team.empty_description', { defaultValue: 'Invite teammates to get started.' })}
        />
      )}
      {!hasError && (users.length === 1 ? <UsersEmpty /> : users.length > 1 ? <UsersList users={users} /> : null)}
    </>
  )
}
