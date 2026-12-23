import { sameAddress } from '~utils/address'

type MemberDraft = {
  organization: string
  processId: string
  // The census the add ran in, when it did: the draft reopens only in that census view
  censusId?: string
  values: Record<string, string>
  passwordHash?: string
  // The labels the member was to get, ticked again when the draft reopens
  labelIds?: string[]
  bought: boolean
}

// A refused member is personal data: it lives in memory only, never in storage or router state, and
// its password only as the hash that was sent.
let draft: MemberDraft | undefined

export const saveMemberDraft = (next: Omit<MemberDraft, 'bought'>) => {
  draft = { ...next, bought: false }
}

export const markMemberDraftBought = (processId: string) => {
  if (draft?.processId === processId) draft = { ...draft, bought: true }
}

// Whether a refused member waits to be reopened in this census view (null: the members list), without taking it
export const hasMemberDraft = (organization: string, censusId: string | null = null) =>
  !!draft && sameAddress(draft.organization, organization) && (draft.censusId ?? null) === censusId

// Taking the draft clears it: a draft is reopened once. Another organization's draft is dropped too; a draft of
// another census view stays for its own view.
export const takeMemberDraft = (organization: string, censusId: string | null = null): MemberDraft | undefined => {
  if (!draft) return undefined
  if (!sameAddress(draft.organization, organization)) {
    draft = undefined
    return undefined
  }
  if (!hasMemberDraft(organization, censusId)) return undefined
  const current = draft
  draft = undefined
  return current
}

// The census a refused member was being added to, for the checkout's way back to it
export const memberDraftCensusId = (processId: string) => (draft?.processId === processId ? draft.censusId : undefined)

export const clearMemberDraft = () => {
  draft = undefined
}
