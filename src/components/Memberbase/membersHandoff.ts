import { generatePath } from 'react-router'
import { Routes } from '~routes'

/** The members list on its first page: where the import page and its links lead. */
export const membersListPath = generatePath(Routes.dashboard.memberbase.members, { page: '1' })

/**
 * The members list filtered to the review queue. Linked from the rail and the import result (B4b, B6).
 *
 * @public
 */
export const membersReviewPath = `${membersListPath}?view=review`

/** The members list filtered to the members a tracked import added. */
export const membersImportPath = (importId: string) => `${membersListPath}?${new URLSearchParams({ import: importId })}`

/** The router state a link sends to the members list, which then opens its new row. */
export type AddMemberState = { addMember: true }
export const addMemberState: AddMemberState = { addMember: true }
