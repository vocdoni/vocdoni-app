import type { VotingProcessResponse } from '@vocdoni/api-types'
import { createContext, useContext } from 'react'
import type { ProcessBrand } from '~utils/process-brand'
import type { ChainRecord, VoterFacts, VoterLocalState, VoterScreen, VoterStep } from './voter-flow'

/** What every voter screen reads (`useVoterFlow()`). Screens call no SDK hook of their own except the SDK's fields. */
export type VoterFlow = {
  screen: VoterScreen
  /** True once the screen has changed after the first one: the new screen's heading takes the focus. */
  moved: boolean
  election: VotingProcessResponse
  brand: ProcessBrand
  facts: VoterFacts
  state: VoterLocalState
  /** Census weight of the connected voter (`useElection().weight`), shown under the cast for a weighted census. */
  weight: number | null
  weighted: boolean
  anonymous: boolean
  /** Every vote id the voter holds, by question id. */
  voteIds: Record<string, string>
  /** Per question id: the SDK's react-components i18n key of the notice that replaces its fields, if any. */
  lockedNotice: (questionId: string) => string | undefined
  /** Per question, in order: the SDK's `voteStatus` value. */
  statuses: (string | undefined)[]
  /** Per question, in order: what the chain is known to hold of its vote (`chainRecordOf`). */
  chain: ChainRecord[]
  /** The answers the last cast left out (`droppedQuestions`), only on the screens that name them (`droppedShownOn`). */
  dropped: readonly { index: number; reason?: string }[]
  /** The walk's questions by index (`walkOf`); empty on a together vote. */
  walk: readonly number[]
  /** Moves the voter on the walk and pushes the step to `history.state`. Does nothing while a cast runs. */
  goTo: (step: VoterStep) => void
  /** Writes a blank vote (an empty list) into the SDK form for a question that allows one, or takes it back. */
  chooseBlank: (index: number, on: boolean) => void
  /** From the tap on the cast until the SDK settles and the flow has read the outcome. */
  casting: boolean
  signOut: () => void
  showResults: (on: boolean) => void
  checkReceipt: () => void
  /** Asks the membership check again (a question whose vote could not be confirmed). */
  recheck: () => void
  /** Opens or leaves "Verify your receipt" (anonymous census). */
  verifyReceipt: (on: boolean) => void
  /** Together: "Back" leaves the open set for `roomOpen`. */
  park: (index: number) => void
  /** Together: "Do not vote on these questions" (`roomSkipped`). Casts nothing. */
  skip: (index: number) => void
  /** Together: back to the open set from `roomOpen` or `roomSkipped`. */
  resume: (index: number) => void
  /** Together: the open set when it has two or more questions, else null. */
  form: readonly number[] | null
  /** The walk's "Vote": casts this question alone (`only`), then moves on when it lands. */
  castQuestion: (index: number) => Promise<void>
  /** Together: casts the votable questions, exactly those (`only`), read when pressed. */
  castGroup: () => Promise<void>
  /** Leaves "Check your vote" for the closed screen again. */
  leaveReceipt: () => void
}

export const VoterFlowContext = createContext<VoterFlow | undefined>(undefined)

export const useVoterFlow = (): VoterFlow => {
  const flow = useContext(VoterFlowContext)
  if (!flow) throw new Error('useVoterFlow must be used inside VoterFlowProvider')
  return flow
}
