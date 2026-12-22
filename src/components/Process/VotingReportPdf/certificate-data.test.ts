import type { VotingProcessResultsResponse } from '@vocdoni/api-types'
import { PROCESS_ID, createElection, createQuestion, createQuestionResults, createResults } from './__fixtures__'
import {
  canDownloadVotingReport,
  isVotingReportPending,
  resolveReportElection,
  resolveReportResults,
} from './certificate-data'

const FINAL = { voteCount: 10, finalResults: true, results: [['7', '3']] }
const LIVE = { voteCount: 10, finalResults: false, results: [['7', '3']] }
const canceled = (id: string) =>
  createQuestion({ id, status: 'CANCELED', results: { voteCount: 4, finalResults: true } })

describe('canDownloadVotingReport', () => {
  it('allows a published process whose questions all published their results', () => {
    expect(canDownloadVotingReport(createElection())).toBe(true)
    expect(
      canDownloadVotingReport(
        createElection({
          questions: [createQuestion({ id: 'q1' }), createQuestion({ id: 'q2' })],
        })
      )
    ).toBe(true)
  })

  it('rejects a process that stopped voting but has no tally to certify', () => {
    // An ended process may still be computing its results, and a canceled one never has any.
    expect(canDownloadVotingReport(createElection({ questions: [createQuestion({ status: 'ENDED' })] }))).toBe(false)
    expect(canDownloadVotingReport(createElection({ questions: [createQuestion({ status: 'CANCELED' })] }))).toBe(false)
  })

  it('rejects a process whose results are only partially computed', () => {
    // `computeProcessStatus` collapses a mix of ENDED and RESULTS to ENDED, so this is exactly
    // the case where a report would certify some questions with no tally at all.
    expect(
      canDownloadVotingReport(
        createElection({
          questions: [createQuestion({ id: 'q1', status: 'RESULTS' }), createQuestion({ id: 'q2', status: 'ENDED' })],
        })
      )
    ).toBe(false)
  })

  // The stored status can trail the chain by minutes (over five after ending a vote by hand).
  it.each(['ONGOING', 'ENDED', 'PAUSED'] as const)('allows a final tally while the status still says %s', (status) => {
    expect(canDownloadVotingReport(createElection({ questions: [createQuestion({ status, results: FINAL })] }))).toBe(
      true
    )
  })

  it('waits for the last question when they finish at different times', () => {
    const questions = [
      createQuestion({ id: 'q1', status: 'ENDED', results: FINAL }),
      createQuestion({ id: 'q2', status: 'ENDED', results: LIVE }),
    ]
    expect(canDownloadVotingReport(createElection({ questions }))).toBe(false)
  })

  it('rejects a question marked final with no tally to read, which is how the chain marks a canceled one', () => {
    const results = { voteCount: 4, finalResults: true }
    expect(canDownloadVotingReport(createElection({ questions: [createQuestion({ status: 'ENDED', results })] }))).toBe(
      false
    )
    expect(canDownloadVotingReport(createElection({ questions: [canceled('q1'), canceled('q2')] }))).toBe(false)
  })

  it('does not wait for a canceled question beside others that have their tally', () => {
    const questions = [createQuestion({ id: 'q1', status: 'ENDED', results: FINAL }), canceled('q2')]
    expect(canDownloadVotingReport(createElection({ questions }))).toBe(true)
  })

  it('rejects ongoing, paused, draft, and non-process values', () => {
    expect(canDownloadVotingReport(createElection({ questions: [createQuestion({ status: 'ONGOING' })] }))).toBe(false)
    expect(canDownloadVotingReport(createElection({ questions: [createQuestion({ status: 'PAUSED' })] }))).toBe(false)
    expect(canDownloadVotingReport({ ...createElection(), published: false })).toBe(false)
    expect(canDownloadVotingReport({ some: 'record' })).toBe(false)
    expect(canDownloadVotingReport(null)).toBe(false)
  })
})

describe('isVotingReportPending', () => {
  it('is true only while an ended process is still computing its tallies', () => {
    expect(isVotingReportPending(createElection({ questions: [createQuestion({ status: 'ENDED' })] }))).toBe(true)
    // Mixed ENDED/RESULTS collapses to ENDED — some questions have no tally yet.
    expect(
      isVotingReportPending(
        createElection({
          questions: [createQuestion({ id: 'q1', status: 'RESULTS' }), createQuestion({ id: 'q2', status: 'ENDED' })],
        })
      )
    ).toBe(true)
  })

  it('is false once results are in, and for processes that will never have any', () => {
    expect(isVotingReportPending(createElection())).toBe(false)
    // A canceled process never produces a tally, so promising a report would be a lie.
    expect(isVotingReportPending(createElection({ questions: [createQuestion({ status: 'CANCELED' })] }))).toBe(false)
    const beforeEnd = new Date('2026-01-02T09:00:00Z')
    const open = createElection({ questions: [createQuestion({ status: 'ONGOING' })] })
    expect(isVotingReportPending(open, beforeEnd)).toBe(false)
    expect(isVotingReportPending({ ...createElection(), published: false })).toBe(false)
    expect(isVotingReportPending(null)).toBe(false)
  })

  it('is true past the scheduled end, whatever the statuses still say', () => {
    const afterEnd = new Date('2026-01-02T10:00:01Z')
    const questions = [
      createQuestion({ id: 'q1', status: 'ONGOING' }),
      createQuestion({ id: 'q2', status: 'PAUSED' }),
      canceled('q3'),
    ]
    expect(isVotingReportPending(createElection({ questions }), afterEnd)).toBe(true)
  })
})

describe('resolveReportElection', () => {
  it('re-fetches the detail read for a weighted census missing totalWeight', async () => {
    const listElection = createElection({ census: { size: 3, weighted: true } })
    const detailElection = createElection({ census: { size: 3, weighted: true, totalWeight: 20 } })
    const get = vi.fn().mockResolvedValue(detailElection)

    await expect(resolveReportElection({ elections: { get } }, listElection)).resolves.toBe(detailElection)
    expect(get).toHaveBeenCalledWith(listElection.id)
  })

  it('re-reads the process even when nothing is missing, so the report never certifies a cached copy', async () => {
    const cached = createElection()
    const fresh = createElection({ questions: [createQuestion({ status: 'RESULTS' })] })
    const get = vi.fn().mockResolvedValue(fresh)

    await expect(resolveReportElection({ elections: { get } }, cached)).resolves.toBe(fresh)
    expect(get).toHaveBeenCalledWith(cached.id)
  })

  it('falls back to the given election when the fetch fails', async () => {
    const listElection = createElection({ census: { size: 3, weighted: true } })
    const get = vi.fn().mockRejectedValue(new Error('offline'))

    await expect(resolveReportElection({ elections: { get } }, listElection)).resolves.toBe(listElection)
  })

  it('falls back to the given election when the fresh read is no longer downloadable', async () => {
    const cached = createElection()
    const get = vi.fn().mockResolvedValue({ ...createElection(), published: false })

    await expect(resolveReportElection({ elections: { get } }, cached)).resolves.toBe(cached)
  })
})

describe('resolveReportResults', () => {
  const finalResults = createResults()
  const liveResults = createResults({ questions: [createQuestionResults({ finalResults: false })] })
  const clientWith = (getResults: () => Promise<VotingProcessResultsResponse>) => ({ elections: { getResults } })

  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it('takes the tallies read now', async () => {
    const getResults = vi.fn().mockResolvedValue(finalResults)

    await expect(resolveReportResults(clientWith(getResults), createElection(), liveResults)).resolves.toBe(
      finalResults
    )
    expect(getResults).toHaveBeenCalledTimes(1)
  })

  it('takes the ones of the process read, with its counters, when the results cannot be read', async () => {
    const getResults = vi.fn().mockRejectedValue(new Error('offline'))
    const election = createElection({
      questions: [createQuestion({ status: 'ENDED', results: FINAL })],
      results: { voteCount: 12 },
    })

    await expect(resolveReportResults(clientWith(getResults), election, null)).resolves.toMatchObject({
      id: PROCESS_ID,
      voteCount: 12,
      questions: [{ questionId: 'question-1', results: [['7', '3']], finalResults: true }],
    })
  })

  it('reads again while the server still answers with a tally from before the end', async () => {
    const getResults = vi.fn().mockResolvedValue(finalResults)
    getResults.mockResolvedValueOnce(liveResults).mockResolvedValueOnce(liveResults)
    const resolved = resolveReportResults(clientWith(getResults), createElection(), liveResults)
    await vi.runAllTimersAsync()

    await expect(resolved).resolves.toBe(finalResults)
    expect(getResults).toHaveBeenCalledTimes(3)
  })

  it('refuses a report with any tally missing', async () => {
    const election = createElection({ questions: [createQuestion(), createQuestion({ id: 'question-2' })] })
    const resolved = resolveReportResults(clientWith(vi.fn().mockResolvedValue(finalResults)), election, finalResults)
    const refused = expect(resolved).rejects.toThrow()
    await vi.runAllTimersAsync()

    await refused
  })

  it('asks for no tally of a canceled question', async () => {
    const election = createElection({ questions: [createQuestion(), canceled('question-2')] })

    await expect(
      resolveReportResults(clientWith(vi.fn().mockResolvedValue(finalResults)), election, null)
    ).resolves.toBe(finalResults)
  })
})
