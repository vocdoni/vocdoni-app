import { electionQueryKeys } from '@vocdoni/react-components'

const questionStatusKey = (processId?: string) => ['process', 'question-status', processId ?? null]

export const QueryKeys = {
  // Keys the @vocdoni/react-providers ElectionProvider reads through (shared
  // cache namespace: ['process', id] / ['process-results', id]) — use these to
  // pre-seed or invalidate the process/results queries it observes. Kept under
  // the app's historical process/results names.
  election: {
    process: electionQueryKeys.election,
    results: electionQueryKeys.results,
  },
  organization: {
    // The address stays in the key even when it is undefined: dropping it collapses an
    // addressless read onto a shorter key that another call shape can also produce, so an
    // addressless failure would surface in a query that never asked for it.
    elections: (address?: string, params?: { page?: number; status?: string }) => [
      'organizations',
      'elections',
      address ?? null,
      params ?? null,
    ],
    // Prefix of every elections list of every organization, to mark them all stale at once.
    electionLists: ['organizations', 'elections'],
    // No `info` key here on purpose: the organization read is owned by react-providers and
    // keyed through its exported `organizationQueryKeys.organization(address)`. Adding an
    // app-local one again would split the cache and fetch the same endpoint twice.
    users: (address?: string) => ['organizations', 'users', address].filter(Boolean),
    pendingUsers: (address?: string) => ['organizations', 'users', 'pending', address].filter(Boolean),
    languages: ['organizations', 'languages'],
    roles: ['organizations', 'roles'],
    types: ['organizations', 'types'],
    meta: (address?: string) => ['organizations', 'meta', address].filter(Boolean),
    members: (address?: string) => ['organizations', 'members', address].filter(Boolean),
    membersImportProgress: (address?: string, jobID?: string) =>
      ['organizations', 'members', address, 'importJobProgress', jobID].filter(Boolean),
    membersImport: (address?: string, importId?: string) =>
      ['organizations', 'members', address, 'imports', importId].filter(Boolean),
    membersReview: (address?: string) => ['organizations', 'members', address, 'review'].filter(Boolean),
    membersNextNumber: (address?: string) => ['organizations', 'members', address, 'next-number'].filter(Boolean),
    membersDuplicates: (address?: string, lookup?: object) =>
      ['organizations', 'members', address, 'duplicates', lookup].filter(Boolean),
    // Every process of the organization, drafts included (the votes list loads them all).
    votes: (address?: string) => ['organizations', 'votes', address ?? null],
    // Prefix of every votes list key: what a publish, a draft save or a status change invalidates.
    votesAll: ['organizations', 'votes'],
    groups: (address?: string) => ['organizations', 'groups', address].filter(Boolean),
    labels: (address?: string) => ['organizations', 'labels', address].filter(Boolean),
    // Pre-flight census validation. `spec` is the normalized census signature, so
    // two orderings of the same credentials share one cache entry.
    censusCheck: (address: string | undefined, spec: string) => [
      'organizations',
      'census-check',
      address ?? null,
      spec,
    ],
    apikeys: (address?: string) => ['organizations', 'apikeys', address].filter(Boolean),
    wallet: (address?: string, page?: number, limit?: number) => [
      'organizations',
      'wallet',
      address ?? null,
      page ?? null,
      limit ?? null,
    ],
  },
  process: {
    participants: (processId?: string, field?: string, value?: string) =>
      ['process', 'participants', processId, field, value].filter(Boolean),
    endDate: (processId?: string) => ['process', 'end-date', processId].filter(Boolean),
    price: (processId?: string) => ['process', 'price', processId].filter(Boolean),
    // Mutation key of the per-question status changes and the end-date change (a prefix of it), so any header action
    // can tell one is running.
    questionStatus: questionStatusKey,
    endDateChange: (processId?: string) => [...questionStatusKey(processId), 'end-date'],
    // The failure a resend can finish, kept per vote so it survives leaving the vote page within the app.
    endDateFailure: (processId?: string) => ['process', 'end-date-failure', processId ?? null],
    // The stored content GET /processes/{processId}/metadata returns, and the mutation that edits it.
    metadata: (processId?: string) => ['process', 'metadata', processId ?? null],
    metadataEdit: (processId?: string) => ['process', 'metadata-edit', processId ?? null],
    metadataHistory: (processId?: string) => ['process', 'metadata-history', processId ?? null],
  },
  integrator: {
    info: (address?: string) => ['integrator', 'info', address].filter(Boolean),
    managed: (address?: string, page?: number, limit?: number) =>
      ['integrator', 'managed', address, page, limit].filter((v) => v !== undefined && v !== null),
  },
  profile: ['profile'],
}
