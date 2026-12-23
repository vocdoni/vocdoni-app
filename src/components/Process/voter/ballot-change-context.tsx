import { useQueryClient } from '@tanstack/react-query'
import type { VotingProcessResponse } from '@vocdoni/api-types'
import { electionQueryKeys } from '@vocdoni/react-components'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react'
import { ballotTextChanges, type BallotTextChange } from './ballot-changes'
import { useVoterFlow } from './flow-context'
import type { VoterScreenKind } from './voter-flow'

type BallotChangeValue = {
  /** Texts corrected since the voter last read the ballot; the vote waits until they press "Got it". */
  changes: BallotTextChange[]
  /** Questions with a text corrected since the voter opened the ballot, by index. */
  edited: ReadonlySet<number>
  acknowledge: () => void
}

const BallotChangeContext = createContext<BallotChangeValue | null>(null)

/** Null outside a {@link BallotChangeProvider}: nothing then reports a corrected ballot. */
export const useBallotChange = () => useContext(BallotChangeContext)

/** The screens that show the ballot's texts; a correction read elsewhere is taken in without a notice. */
export const BALLOT_SCREENS: ReadonlySet<VoterScreenKind> = new Set<VoterScreenKind>([
  'question',
  'summary',
  'roomSet',
  'roomAll',
])

const REVIEW_SCREENS: ReadonlySet<VoterScreenKind> = new Set<VoterScreenKind>(['summary', 'roomAll'])

/**
 * Notices the organiser correcting the ballot's texts while the voter is on it. It diffs the polled process read
 * against the texts the voter last took in.
 */
export const BallotChangeProvider = ({ children }: PropsWithChildren) => {
  const { election, screen } = useVoterFlow()
  const queryClient = useQueryClient()
  const onBallot = BALLOT_SCREENS.has(screen.kind)
  const [seen, setSeen] = useState<VotingProcessResponse>(election)
  const [edited, setEdited] = useState<ReadonlySet<number>>(new Set())

  const changes = useMemo(() => (onBallot ? ballotTextChanges(seen, election) : []), [onBallot, seen, election])

  useEffect(() => {
    if (!onBallot && seen !== election) setSeen(election)
  }, [onBallot, seen, election])

  // The review step reads the process again, so a correction made since the last poll shows before the vote is cast.
  const reviewing = REVIEW_SCREENS.has(screen.kind)
  useEffect(() => {
    if (reviewing) void queryClient.invalidateQueries({ queryKey: electionQueryKeys.election(election.id) })
  }, [reviewing, queryClient, election.id])

  const acknowledge = useCallback(() => {
    setEdited((before) => new Set([...before, ...changes.flatMap((change) => change.question ?? [])]))
    setSeen(election)
  }, [changes, election])

  const value = useMemo(() => ({ changes, edited, acknowledge }), [changes, edited, acknowledge])
  return <BallotChangeContext.Provider value={value}>{children}</BallotChangeContext.Provider>
}
