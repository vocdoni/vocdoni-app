import { useQuery } from '@tanstack/react-query'
import { computeProcessStatus } from '@vocdoni/api-client'
import type { QuestionStatus, VotingProcessResponse } from '@vocdoni/api-types'

import { getChainGatewayUrl } from '~utils/vocdoni-network'

import { QueryKeys } from './keys'

/**
 * A process left to run its course still ends a few seconds either side of its schedule — the chain
 * stops it at the block crossing `endDate`. Only a larger gap means somebody actually stopped it
 * ahead of time, so anything inside this window is treated as having ended as configured.
 */
const EARLY_END_TOLERANCE_MS = 60_000

const stoppedVotingStatuses = new Set<QuestionStatus>(['ENDED', 'CANCELED', 'RESULTS'])

/** True once the process no longer accepts votes, however it got there. */
export const hasStoppedVoting = (election?: VotingProcessResponse | null) =>
  !!election && stoppedVotingStatuses.has(computeProcessStatus(election.questions))

// The report waits for this read: a gateway that never answers must not hold it back.
const GATEWAY_TIMEOUT_MS = 5_000

/** The `endDate` the chain recorded for one question's election, or null when unreadable. */
const fetchQuestionEndDate = async (gatewayUrl: string, upstreamId: string): Promise<Date | null> => {
  try {
    const response = await fetch(`${gatewayUrl}/elections/${upstreamId}`, {
      signal: AbortSignal.timeout(GATEWAY_TIMEOUT_MS),
    })

    if (!response.ok) return null

    const endDate = new Date(((await response.json()) as { endDate?: string }).endDate ?? '')

    return Number.isNaN(endDate.getTime()) ? null : endDate
  } catch {
    return null
  }
}

/**
 * When voting actually stopped, read from the chain.
 *
 * The SaaS process keeps `endDate` as the *configured* end and never rewrites it, so a process
 * stopped ahead of schedule still reports its original deadline. Each question is its own on-chain
 * election and the chain records the real end, so the process ends when its last question does.
 *
 * Returns null unless every question can be read, leaving callers on the end the backend holds: the question that
 * could not be read may be the last one that closed.
 */
export const fetchOnChainEndDate = async (election: VotingProcessResponse): Promise<Date | null> => {
  // Read from the process' own chain, not VOCDONI_ENVIRONMENT. An unknown chain has no gateway.
  const gatewayUrl = getChainGatewayUrl(election.chainId)
  const upstreamIds = election.questions.map((question) => question.upstreamId).filter((id): id is string => !!id)

  if (!gatewayUrl || !upstreamIds.length) return null

  const read = await Promise.all(upstreamIds.map((id) => fetchQuestionEndDate(gatewayUrl, id)))
  const endDates = read.filter((date): date is Date => date !== null)

  if (endDates.length < read.length) return null

  return endDates.reduce((latest, date) => (date > latest ? date : latest))
}

/**
 * The moment voting really stopped, but only when the process was stopped meaningfully before its
 * configured end — otherwise null, since there is nothing to report beyond the configured date.
 */
export const getEarlyEndDate = (election: VotingProcessResponse, onChainEndDate?: Date | null): Date | null => {
  if (!onChainEndDate) return null

  const configured = new Date(election.endDate)

  if (Number.isNaN(configured.getTime())) return null

  return configured.getTime() - onChainEndDate.getTime() > EARLY_END_TOLERANCE_MS ? onChainEndDate : null
}

/**
 * The early end date of a process, or null when it ran to its configured end (or the chain could
 * not be read). Only queried once the process has stopped accepting votes — there is no early end
 * to report before that, and the read costs one gateway request per question.
 */
export const useProcessEarlyEndDate = (election?: VotingProcessResponse | null) =>
  useQuery({
    queryKey: QueryKeys.process.endDate(election?.id),
    queryFn: async () => getEarlyEndDate(election!, await fetchOnChainEndDate(election!)),
    enabled: hasStoppedVoting(election),
    staleTime: Infinity,
    retry: false,
  })
