import { useQueryClient } from '@tanstack/react-query'
import { resolveEndDate } from '@vocdoni/api-client'
import type { VotingProcessResponse, VotingProcessResultsResponse } from '@vocdoni/api-types'
import { ElectionProvider, useOrganization } from '@vocdoni/react-components'
import { useEffect } from 'react'
import { generatePath, useLoaderData, useNavigate } from 'react-router'
import { ProcessView } from '~components/Process/Dashboard/ProcessView'
import { QueryKeys } from '~queries/keys'
import { Routes } from '~src/router/routes'
import { isQuestionByQuestion } from '~src/types/voting-process'
import { sameAddress } from '~utils/address'
import { activeQuestionIds, isAwaitingResults, isVoteOver } from '~utils/vote-state'

const POLL_MS = 30_000
const LIVE_POLL_MS = 10_000
const RESULTS_POLL_MS = 5_000
// A tally takes seconds. One that is still missing after this long is stuck, so it is only checked now and then.
const SLOW_TALLY_MS = 15 * 60_000

/** How long ago the vote ended, negative while it has not. */
const sinceEnd = (data: VotingProcessResponse, now: Date): number =>
  now.getTime() - (resolveEndDate(data)?.getTime() ?? Infinity)

/**
 * The process poll: 5 s from the end of the vote until its results are final, so they show as soon as they exist;
 * 10 s while a question-by-question vote has an active question, so the organiser's turnout and question states keep
 * up with the room; 30 s otherwise.
 */
export const calcRefetchInterval = (data: VotingProcessResponse | undefined, now: Date = new Date()): number => {
  if (!data) return POLL_MS
  const ended = sinceEnd(data, now)
  if (isAwaitingResults(data, now)) return ended < SLOW_TALLY_MS ? RESULTS_POLL_MS : POLL_MS
  const qbq = isQuestionByQuestion(data)
  const poll = qbq && activeQuestionIds(data, now).length > 0 ? LIVE_POLL_MS : POLL_MS
  // A read just after the scheduled end, instead of up to a whole poll later.
  return ended < 0 ? Math.min(poll, RESULTS_POLL_MS - ended) : poll
}

/** `calcRefetchInterval` as TanStack Query's `refetchInterval`, which receives the query, not its data. */
export const makeRefetchInterval = (query: { state: { data: VotingProcessResponse | undefined } }): number =>
  calcRefetchInterval(query.state.data)

/** The results poll: the process one's pace once the vote is over, until every tally it holds is final. */
export const calcResultsRefetchInterval = (
  results: VotingProcessResultsResponse | null | undefined,
  data: VotingProcessResponse | undefined,
  now: Date = new Date()
): number => {
  const counting = results?.questions?.some(({ finalResults }) => !finalResults)
  if (!data || !counting || !isVoteOver(data, now)) return POLL_MS
  return sinceEnd(data, now) < SLOW_TALLY_MS ? RESULTS_POLL_MS : POLL_MS
}

const DashboardProcessViewElement = () => {
  const { organization } = useOrganization()
  const election = useLoaderData() as VotingProcessResponse
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  // Redirect to processes list when current organization does not own this process
  useEffect(() => {
    if (!organization || !election) return
    if (!sameAddress(organization.address, election.orgAddress)) {
      navigate(generatePath(Routes.dashboard.processes.all, { page: '1' }), { replace: true })
    }
  }, [organization, election, navigate])

  // The route loader pre-seeds the ['election', id] query, so the provider renders
  // straight from cache instead of re-fetching the process.
  //
  // Poll the process more often (10 s) while a question-by-question vote has an active
  // question, so the organiser sees turnout and state changes quickly during live voting,
  // and both reads every 5 s from the end of the vote until the final results are in.
  // Both reads get refetchOnWindowFocus: 'always' so the tab is current after a switch.
  return (
    <ElectionProvider
      id={election.id}
      queryOptions={{ refetchInterval: makeRefetchInterval, refetchOnWindowFocus: 'always' }}
      resultsQueryOptions={{
        refetchInterval: ({ state }) =>
          calcResultsRefetchInterval(state.data, queryClient.getQueryData(QueryKeys.election.process(election.id))),
        refetchOnWindowFocus: 'always',
      }}
    >
      <ProcessView />
    </ElectionProvider>
  )
}

export default DashboardProcessViewElement
