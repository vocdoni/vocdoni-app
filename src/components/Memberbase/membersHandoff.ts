import { generatePath } from 'react-router'
import { Routes } from '~routes'

/** The members list on its first page: where the import page and its links lead. */
export const membersListPath = generatePath(Routes.dashboard.memberbase.members, { page: '1' })

/** The members list of one census, where a member refused in it is reopened and the checkout returns to. */
export const membersCensusPath = (censusId: string) => `${membersListPath}?${new URLSearchParams({ census: censusId })}`

/** The members list filtered to the review queue, linked from the rail. */
export const membersReviewPath = `${membersListPath}?view=review`

/** The members list filtered to the members with all of these labels: the filter ANDs them. */
export const membersLabelsPath = (labelIds: string[]) =>
  `${membersListPath}?${new URLSearchParams({ labels: labelIds.join(',') })}`

/** The review queue filtered to the rows one import left in it. */
export const membersImportReviewPath = (importId: string) =>
  `${membersReviewPath}&${new URLSearchParams({ import: importId })}`

/** The members list filtered to the members a tracked import added. */
export const membersImportPath = (importId: string) => `${membersListPath}?${new URLSearchParams({ import: importId })}`

/** The router state a link sends to the members list, which then opens its new row. */
export type AddMemberState = { addMember: true }
export const addMemberState: AddMemberState = { addMember: true }
