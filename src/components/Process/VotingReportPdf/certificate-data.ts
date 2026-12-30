import type {
  MultiLangString,
  PublishedVotingProcessResponse,
  VotingProcessResponse,
  VotingProcessResultsResponse,
} from '@vocdoni/api-types'
import { useElection } from '@vocdoni/react-components'
import { hasFinalResults, isAwaitingResults } from '~utils/vote-state'

/** Anything callers may hand us as an election: a typed process response or an untyped record. */
export type ElectionLike = VotingProcessResponse | Record<string, unknown> | null | undefined

/** Minimal client surface the report needs — matches `useApiClient().client.elections`. */
type ReportClientLike = {
  elections?: {
    get?: (id: string) => Promise<VotingProcessResponse>
    getResults?: (id: string) => Promise<VotingProcessResultsResponse>
  }
} | null

type ElectionReportContext = {
  election: PublishedVotingProcessResponse
  results: VotingProcessResultsResponse | null
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isVotingProcess = (value: unknown): value is VotingProcessResponse =>
  isRecord(value) &&
  typeof value.id === 'string' &&
  typeof value.published === 'boolean' &&
  Array.isArray(value.questions)

/**
 * The report certifies a tally, so it waits for every question's final one: a report made earlier would certify
 * partial or empty results. See {@link isVotingReportPending} for that window.
 */
export const canDownloadVotingReport = (election?: ElectionLike): election is PublishedVotingProcessResponse =>
  isVotingProcess(election) && election.published && hasFinalResults(election)

/**
 * The vote is over but its tallies are still being computed, so the report is announced (disabled) rather than
 * hidden: it becomes available on its own. A canceled vote never has a tally, so its report stays hidden.
 */
export const isVotingReportPending = (election?: ElectionLike, now?: Date): boolean =>
  isVotingProcess(election) && isAwaitingResults(election, now)

/** SaaS multilingual strings key by locale with `default` as the fallback; older data may miss it. */
export const getDefaultText = (value?: MultiLangString | string | null): string => {
  if (!value) return ''
  if (typeof value === 'string') return value
  return value.default ?? Object.values(value).find((entry) => typeof entry === 'string' && entry) ?? ''
}

/** Fetch the per-question results; the route is public but 404s while there are no tallies. */
const fetchProcessResults = async (
  client: ReportClientLike,
  processId: string
): Promise<VotingProcessResultsResponse | null> => {
  try {
    return (await client?.elections?.getResults?.(processId)) ?? null
  } catch {
    return null
  }
}

/**
 * Re-read `GET /processes/{id}` at download time. The report certifies a point in time, so it must
 * not be built from whatever happens to sit in the election cache: list rows never poll at all, so the
 * cached process can be a whole session behind. It also recovers `census.totalWeight`, which list reads
 * omit (only the detail read carries it) — without it a report started from a list row loses the weighted
 * eligible-power values. Falls back to the given election when the read fails or is no longer downloadable.
 */
export const resolveReportElection = async (
  client: ReportClientLike,
  election: PublishedVotingProcessResponse
): Promise<PublishedVotingProcessResponse> => {
  try {
    const fresh = await client?.elections?.get?.(election.id)
    return fresh && canDownloadVotingReport(fresh) ? fresh : election
  } catch {
    return election
  }
}

// The backend serves a tally from a cache of up to 5 s, so the reads span a little more than that.
const RESULTS_READS = 4
const RESULTS_RETRY_MS = 2_000

/** Whether `results` holds the final tally of every question the report certifies. */
const holdsFinalTallies = (election: VotingProcessResponse, results: VotingProcessResultsResponse): boolean => {
  const served = new Map((results.questions ?? []).map((entry) => [entry.questionId, entry]))
  return election.questions.every((question) => {
    const entry = served.get(question.id)
    return question.status === 'CANCELED' || (entry?.finalResults === true && !!entry.results?.length)
  })
}

/** The tallies the process read carries, in the shape of the results read. */
const carriedResults = (election: PublishedVotingProcessResponse): VotingProcessResultsResponse => ({
  ...election.results,
  id: election.id,
  questions: election.questions.flatMap(({ id, upstreamId, results }) =>
    results ? [{ ...results, questionId: id, upstreamId }] : []
  ),
})

/**
 * The final tallies to certify: read again now, else the ones the process read carries, else the cached ones. Throws
 * when none is complete after a few reads, since a report without its results must never be issued.
 */
export const resolveReportResults = async (
  client: ReportClientLike,
  election: PublishedVotingProcessResponse,
  cached: VotingProcessResultsResponse | null
): Promise<VotingProcessResultsResponse> => {
  for (let read = 1; ; read++) {
    const candidates = [await fetchProcessResults(client, election.id), carriedResults(election), cached]
    const complete = candidates.find((results) => !!results && holdsFinalTallies(election, results))
    if (complete) return complete
    if (read === RESULTS_READS) throw new Error('The final results could not be read')
    await new Promise((resolve) => setTimeout(resolve, RESULTS_RETRY_MS))
  }
}

export const useOptionalElectionContext = () => {
  try {
    return useElection()
  } catch {
    return null
  }
}

/** The process the report is about: the election context's, else the one passed in. */
export const getReportElection = (
  electionContext: ReturnType<typeof useOptionalElectionContext>,
  fallbackElection?: ElectionLike
): VotingProcessResponse | undefined => {
  const contextElection = isVotingProcess(electionContext?.election) ? electionContext.election : undefined

  return contextElection ?? (isVotingProcess(fallbackElection) ? fallbackElection : undefined)
}

export const getReportContext = (
  electionContext: ReturnType<typeof useOptionalElectionContext>,
  fallbackElection?: ElectionLike
): ElectionReportContext | null => {
  const contextElection = isVotingProcess(electionContext?.election) ? electionContext.election : undefined
  const election = getReportElection(electionContext, fallbackElection)

  if (!canDownloadVotingReport(election)) return null

  return {
    election,
    // Only a last-resort fallback for the download: the tallies are always re-read at click time
    // (see `useVotingReportPdfDownload`), and this cached copy is used solely when that read fails.
    results: (contextElection && electionContext?.results) || null,
  }
}
