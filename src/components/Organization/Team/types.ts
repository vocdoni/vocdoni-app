import type { DialogRootProps } from '@chakra-ui/react'

type UserInfo = {
  id: number
  email: string
  firstName: string
  lastName: string
}

export type ActiveUser = {
  info: UserInfo
  role: string
  expiration?: string
}

export type PendingUser = {
  id: string
  email: string
  role: string
  expiration?: string
  info?: undefined
}

export type User = ActiveUser | PendingUser

export const isActiveUser = (user: User): user is ActiveUser => !!user.info

type UserModalProps<T extends User> = {
  user: T
} & Pick<DialogRootProps, 'open' | 'onOpenChange'>

export type ActiveUserModalProps = UserModalProps<ActiveUser>
export type PendingUserModalProps = UserModalProps<PendingUser>

export type UpdateRoleBody = {
  role: string
}

export type UpdateRoleParams = {
  id: string
  body: UpdateRoleBody
}
