import { generatePath } from 'react-router'
import { Routes } from '~routes'

/** The members list on its first page: where the import page and its links lead. */
export const membersListPath = generatePath(Routes.dashboard.memberbase.members, { page: '1' })

/** The router state a link sends to the members list, which then opens its new row. */
export type AddMemberState = { addMember: true }
export const addMemberState: AddMemberState = { addMember: true }
