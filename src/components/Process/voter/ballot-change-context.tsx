import { useQueryClient } from '@tanstack/react-query'
import type { VotingProcessResponse } from '@vocdoni/api-types'
import { electionQueryKeys } from '@vocdoni/react-components'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react'
import { useMetadataVerificationContext } from '~components/Process/MetadataVerification/context'
import { createBlobUrls, revokeBlobUrls } from '~components/Process/MetadataVerification/gate'
import type { MediaVerification } from '~components/Process/MetadataVerification/verify'
import { ballotImageChanges, ballotTextChanges, type BallotChange } from './ballot-changes'
import { useVoterFlow } from './flow-context'
import { nothingLeftToCast, type VoterScreenKind } from './voter-flow'

type BallotChangeValue = {
  /**
   * Texts and images corrected since the voter last read the ballot. The vote waits until they press "Got it"; with
   * nothing left to cast they stay, for "Show changes".
   */
  changes: BallotChange[]
  /** Nothing is left for this voter to cast: a correction is told quietly, with nothing to take in. */
  voted: boolean
  /** The `src` an image had when the voter last took the ballot in, from the bytes verified then. */
  seenSrc: (url: string) => string | undefined
  /** Questions with a text or image corrected since the voter opened the ballot, by index. */
  edited: ReadonlySet<number>
  acknowledge: () => void
}

const BallotChangeContext = createContext<BallotChangeValue | null>(null)

/** Null outside a {@link BallotChangeProvider}: nothing then reports a corrected ballot. */
export const useBallotChange = () => useContext(BallotChangeContext)

/** The screens that show the ballot to vote on. */
const BALLOT_SCREENS: ReadonlySet<VoterScreenKind> = new Set<VoterScreenKind>([
  'question',
  'summary',
  'roomSet',
  'roomAll',
])

/** The screens of a voter who holds no ballot yet: what they read is taken in without a notice. */
const ENTRY_SCREENS: ReadonlySet<VoterScreenKind> = new Set<VoterScreenKind>([
  'identify',
  'code',
  'upcoming',
  'closed',
  'canceled',
  'notEligible',
])

const REVIEW_SCREENS: ReadonlySet<VoterScreenKind> = new Set<VoterScreenKind>(['summary', 'roomAll'])

/**
 * Notices the organiser correcting the ballot while the voter is on it. It diffs the polled process read against the
 * texts the voter last took in, and the verified images against the content hashes committed then.
 */
export const BallotChangeProvider = ({ children }: PropsWithChildren) => {
  const { election, screen, facts } = useVoterFlow()
  const queryClient = useQueryClient()
  const onBallot = BALLOT_SCREENS.has(screen.kind)
  const entering = ENTRY_SCREENS.has(screen.kind)
  const voted =
    screen.kind === 'voted' ||
    screen.kind === 'alreadyVoted' ||
    (onBallot && !!facts.room && nothingLeftToCast(facts.room.questions))
  const compares = onBallot || voted
  const [seen, setSeen] = useState<VotingProcessResponse>(election)
  const [edited, setEdited] = useState<ReadonlySet<number>>(new Set())
  const media = useMetadataVerificationContext()?.data?.media
  const [seenMedia, setSeenMedia] = useState<MediaVerification[]>([])
  const hashes = useMemo(() => hashesOf(media ?? []), [media])
  const seenHashes = useMemo(() => hashesOf(seenMedia), [seenMedia])

  const changes = useMemo<BallotChange[]>(
    () =>
      compares ? [...ballotTextChanges(seen, election), ...ballotImageChanges(seen, election, seenHashes, hashes)] : [],
    [compares, seen, election, seenHashes, hashes]
  )

  useEffect(() => {
    if (entering && seen !== election) setSeen(election)
  }, [entering, seen, election])

  // Images first verified past the entry are taken in as seen; one already seen keeps its hash until "Got it".
  useEffect(() => {
    if (!media) return
    setSeenMedia((before) => {
      if (entering) return media
      const known = new Set(before.map((medium) => medium.url))
      const added = media.filter((medium) => !known.has(medium.url))
      return added.length ? [...before, ...added] : before
    })
  }, [media, entering])

  const [seenSrcs, setSeenSrcs] = useState<Record<string, string>>({})
  useEffect(() => {
    const urls = createBlobUrls(seenMedia)
    setSeenSrcs(urls)
    return () => revokeBlobUrls(urls)
  }, [seenMedia])
  const seenSrc = useCallback((url: string) => seenSrcs[url], [seenSrcs])

  // The review step reads the process again, so a correction made since the last poll shows before the vote is cast.
  const reviewing = REVIEW_SCREENS.has(screen.kind)
  useEffect(() => {
    if (reviewing) void queryClient.invalidateQueries({ queryKey: electionQueryKeys.election(election.id) })
  }, [reviewing, queryClient, election.id])

  const acknowledge = useCallback(() => {
    setEdited((before) => new Set([...before, ...changes.flatMap((change) => change.question ?? [])]))
    setSeen(election)
    if (media) setSeenMedia(media)
  }, [changes, election, media])

  const value = useMemo(
    () => ({ changes, voted, seenSrc, edited, acknowledge }),
    [changes, voted, seenSrc, edited, acknowledge]
  )
  return <BallotChangeContext.Provider value={value}>{children}</BallotChangeContext.Provider>
}

const hashesOf = (media: MediaVerification[]) =>
  Object.fromEntries(media.flatMap((medium) => (medium.expectedHash ? [[medium.url, medium.expectedHash]] : [])))
