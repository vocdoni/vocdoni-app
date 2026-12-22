import { type VoteRow, type VoteState } from '~utils/vote-state'

// Votes in these states still take the census's members, so removing or deleting changes them.
const IN_PROGRESS: VoteState[] = ['ready', 'live', 'paused']

export const inProgressVotes = (rows: readonly VoteRow[]): VoteRow[] =>
  rows.filter(({ state }) => IN_PROGRESS.includes(state))
