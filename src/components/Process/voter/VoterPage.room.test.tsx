import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { VotingProcessResponse } from '@vocdoni/api-types'
import { electionQueryKeys } from '@vocdoni/react-components'
import { QueryClient } from '@tanstack/react-query'
import { AllProviders, createTestQueryClient } from '~src/test-utils'
import type { ProcessBrand } from '~utils/process-brand'
import { VoterPage } from './VoterPage'

// The real SDK (providers, question form and fields): only the network is faked. The setup file stubs
// react-components' hooks for component tests; this suite needs the real ones.
// `form` holds the question form the app last read, unchanged, for a test that reads the answers it registered.
const form = vi.hoisted(() => ({
  current: undefined as undefined | { fmethods: { getValues: () => object; control: { _fields: object } } },
}))
vi.mock('@vocdoni/react-components', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vocdoni/react-components')>()
  return { ...actual, useQuestionsForm: () => (form.current = actual.useQuestionsForm()) }
})

const NOW = Date.UTC(2026, 5, 15, 10, 0, 0)
const hex = (c: string) => c.repeat(64)
const brand: ProcessBrand = { branded: false, name: 'Ateneu' }

type Status = 'ONGOING' | 'PAUSED' | 'ENDED' | 'RESULTS' | 'CANCELED'
const single = (n: number, status: Status, voteCount = 0, secret = false) => ({
  id: `q${n}`,
  parentProcessId: 'p1',
  upstreamId: hex(String(n)),
  title: { default: `Question ${n}` },
  description: { default: '' },
  choices: [
    { title: { default: `Yes ${n}` }, value: 0 },
    { title: { default: `No ${n}` }, value: 1 },
  ],
  type: 'singlechoice',
  typeSetup: { maxChoices: 1, minChoices: 1, uniqueChoices: false },
  ballotProtocol: {
    maxCount: 1,
    maxValue: 1,
    maxVoteOverwrites: 0,
    costExponent: 1,
    uniqueValues: false,
    maxTotalCost: 0,
    costFromWeight: false,
  },
  secretUntilTheEnd: secret,
  // A secret question is cast sealed to the keykeepers' keys; the provider refuses to cast it before they are published.
  encryptionKeys: secret ? [{ index: 0, key: hex('3') }] : undefined,
  status,
  metadata: {},
  results: { voteCount, maxVoters: 10, finalResults: status === 'RESULTS', results: [] },
})
// A question-by-question vote (created PAUSED); three questions in these statuses. `layout`: the creator's choice on
// every question (`voterLayout`), unset for a vote that predates it.
const qbqProcess = (statuses: Status[], voteCounts: number[] = statuses.map(() => 0), layout?: 'together') =>
  ({
    id: 'p1',
    orgAddress: 'abc',
    chainId: 'vocdoni/TEST/1',
    initialStatus: 'PAUSED',
    title: { default: 'Assemblea' },
    description: { default: '' },
    header: '',
    published: true,
    startDate: '2026-06-01T00:00:00.000Z',
    endDate: '2026-12-01T00:00:00.000Z',
    census: { authFields: ['memberNumber'], twoFaFields: [], weighted: false, anonymous: false },
    questions: statuses.map((status, index) => ({
      ...single(index + 1, status, voteCounts[index]),
      metadata: layout ? { voterLayout: layout } : {},
      endedAt:
        status === 'RESULTS' || status === 'ENDED' ? new Date(NOW - (10 - index) * 60_000).toISOString() : undefined,
    })),
  }) as unknown as VotingProcessResponse

// The check's answer on whether a sign request made now would pass: only an open question is votable.
const votableNowOf = (status: Status) =>
  status === 'ONGOING' ? { votableNow: true } : { votableNow: false, reason: status === 'PAUSED' ? 'paused' : 'closed' }

const QUESTION_OF: Record<string, string> = { [hex('1')]: 'q1', [hex('2')]: 'q2', [hex('3')]: 'q3' }
const server = {
  process: qbqProcess(['PAUSED', 'PAUSED', 'PAUSED']),
  voted: new Set<string>(),
  batches: [] as string[][],
  /** How long the check takes, in ms: a slow check leaves the cast's re-check to overlap the process read. */
  checkDelay: 0,
  /** Whether the check says `votableNow`: a backend that does not sends none, and a refused sign then is the answer. */
  sendsVotableNow: true,
  /** Questions the check reads as not votable now, with its reason, whatever the process read says. */
  notVotable: {} as Record<string, string>,
}
const votableOf = (id: string) =>
  id in server.notVotable
    ? { votableNow: false, reason: server.notVotable[id] }
    : votableNowOf(server.process.questions.find((q) => q.id === id)?.status as Status)
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
let lastBatch: string[] = []

const fetchStub = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const request = input instanceof Request ? input : new Request(String(input), init)
  const { pathname } = new URL(request.url)
  if (request.method === 'GET' && pathname === '/processes/p1') return json(200, server.process)
  if (pathname === '/processes/p1/results') return json(404, { error: 'none' })
  if (pathname === '/processes/p1/auth/0') return json(200, { authToken: 'tok' })
  if (pathname === '/processes/p1/check') {
    await new Promise((resolve) => setTimeout(resolve, server.checkDelay))
    return json(200, {
      belongsToProcess: true,
      questions: ['q1', 'q2', 'q3'].map((id, i) => ({
        questionId: id,
        upstreamId: hex(String(i + 1)),
        canVote: true,
        hasVoted: server.voted.has(id),
        hasSigned: server.voted.has(id),
        ...(server.sendsVotableNow ? votableOf(id) : {}),
      })),
    })
  }
  if (pathname === '/processes/p1/sign-info') return json(200, { consumed: [] })
  if (pathname === '/processes/p1/sign-batch') {
    const body = JSON.parse(await request.text())
    const ballots = body.ballots as { upstreamId: string }[]
    const ids = ballots.map((b) => QUESTION_OF[b.upstreamId])
    server.batches.push(ids)
    const closed = ids.findIndex((id) => server.process.questions.find((q) => q.id === id)?.status !== 'ONGOING')
    if (closed >= 0) {
      return json(401, { error: `question is not open for voting: at index ${closed}`, code: 40001 })
    }
    lastBatch = ids
    return json(200, {
      signatures: ballots.map((ballot) => ({
        upstreamId: ballot.upstreamId,
        signature: `0x${'1b'.repeat(65)}`,
        weight: '01',
      })),
    })
  }
  if (pathname === '/votes') return json(200, { jobId: 'job-1' })
  if (pathname === '/jobs/job-1') {
    lastBatch.forEach((id) => server.voted.add(id))
    return json(200, {
      jobId: 'job-1',
      type: 'relay_votes',
      status: 'completed',
      result: { votes: lastBatch.map((id) => ({ status: 'completed', voteID: `vote-${id}` })) },
    })
  }
  return json(404, { error: `no fake for ${pathname}` })
})

let queryClient: QueryClient
beforeEach(() => {
  vi.useFakeTimers({
    shouldAdvanceTime: true,
    toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
  })
  vi.setSystemTime(NOW)
  vi.stubGlobal('fetch', fetchStub)
  server.process = qbqProcess(['PAUSED', 'PAUSED', 'PAUSED'])
  server.voted = new Set()
  server.batches = []
  server.checkDelay = 0
  server.sendsVotableNow = true
  server.notVotable = {}
  lastBatch = []
  queryClient = createTestQueryClient()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const renderPage = (election = server.process, pageBrand = brand) =>
  render(
    <AllProviders queryClient={queryClient}>
      <VoterPage id='p1' election={election} brand={pageBrand} />
    </AllProviders>
  )

const onScreen = async (kind: string) =>
  waitFor(() => expect(screen.getByTestId('voter-screen')).toHaveAttribute('data-screen', kind), { timeout: 4000 })
const current = () => screen.getByTestId('voter-screen')
const pushServer = (process: VotingProcessResponse) => {
  server.process = process
  act(() => queryClient.setQueryData(electionQueryKeys.election('p1'), process))
}

const identify = async (landing: string) => {
  await onScreen('identify')
  fireEvent.change(within(current()).getByRole('textbox'), { target: { value: '42' } })
  fireEvent.click(within(current()).getByRole('checkbox', { hidden: true }))
  fireEvent.click(within(current()).getByRole('button', { name: 'voter.continue' }))
  await onScreen(landing)
}

describe('question by question on the real SDK (boards V4VoterWideLive)', () => {
  it('identifies first, waits on frame 0, and a question that opens takes the voter to it with no reload', async () => {
    renderPage(server.process)
    await identify('roomNotStarted')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('voter.room.not_started_title')
    pushServer(qbqProcess(['ONGOING', 'PAUSED', 'PAUSED']))
    await onScreen('roomQuestion')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Question 1')
    // The new title takes the focus (auto-navigation).
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }))
  })

  it('skips and returns, leaves for the room and returns, and a close without a vote reads 3c', async () => {
    server.process = qbqProcess(['ONGOING', 'PAUSED', 'PAUSED'])
    renderPage(server.process)
    await identify('roomQuestion')
    fireEvent.click(within(current()).getByRole('button', { name: 'voter.room.skip' }))
    await onScreen('roomSkipped')
    fireEvent.click(within(current()).getByRole('button', { name: 'voter.room.vote_question' }))
    await onScreen('roomQuestion')
    fireEvent.click(screen.getByRole('button', { name: 'voter.back' }))
    await onScreen('roomOpen')
    fireEvent.click(screen.getByRole('button', { name: 'voter.room.vote_now' }))
    await onScreen('roomQuestion')
    pushServer(qbqProcess(['RESULTS', 'PAUSED', 'PAUSED'], [4, 0, 0]))
    await onScreen('roomMissed')
    expect(server.batches).toEqual([])
  })

  it('keeps the chosen answer across a poll and a pause, with the button off while paused', async () => {
    server.process = qbqProcess(['ONGOING', 'PAUSED', 'PAUSED'])
    renderPage(server.process)
    await identify('roomQuestion')
    fireEvent.click(within(current()).getByDisplayValue('1'))
    pushServer(qbqProcess(['PAUSED', 'PAUSED', 'PAUSED'], [3, 0, 0]))
    await waitFor(() => expect(within(current()).getByRole('status')).toHaveTextContent('voter.paused.notice_title'))
    expect(screen.getByTestId('voter-cast')).toHaveAttribute('aria-disabled', 'true')
    pushServer(qbqProcess(['ONGOING', 'PAUSED', 'PAUSED'], [3, 0, 0]))
    await waitFor(() => expect(within(current()).getByDisplayValue('1')).toBeChecked())
  })

  it('shows no results while the vote runs (R11)', async () => {
    server.process = qbqProcess(['RESULTS', 'ONGOING', 'PAUSED'], [4, 1, 0])
    renderPage(server.process)
    await onScreen('identify')
    fireEvent.click(screen.getByTestId('voter-show-results'))
    await onScreen('results')
    expect(screen.getByText(/voter\.results\.hidden_help/)).toBeInTheDocument()
  })

  it('a returning voter whose open question is on chain sees frame 3 without the answer', async () => {
    server.process = qbqProcess(['ONGOING', 'PAUSED', 'PAUSED'])
    server.voted.add('q1')
    renderPage(server.process)
    await identify('roomVoted')
    expect(screen.queryByText('voter.room.voted_help')).toBeNull()
  })

  describe('casting', () => {
    it('casts the open question alone, shows frame 3, then 4 when it closes, then the next one', async () => {
      server.process = qbqProcess(['RESULTS', 'ONGOING', 'PAUSED'], [4, 0, 0])
      renderPage(server.process)
      await identify('roomQuestion')
      fireEvent.click(within(current()).getByDisplayValue('0'))
      await waitFor(() => expect(screen.getByTestId('voter-cast')).not.toHaveAttribute('aria-disabled'))
      fireEvent.click(screen.getByTestId('voter-cast'))
      await onScreen('roomVoted')
      expect(server.batches).toEqual([['q2']])
      // No room frame names the answer (gate-3 F1, owner ruling 2026-11-24).
      expect(screen.queryByText('voter.room.voted_help')).toBeNull()
      expect(screen.queryByText('voter.room.voted_elsewhere')).toBeNull()
      pushServer(qbqProcess(['RESULTS', 'RESULTS', 'PAUSED'], [4, 1, 0]))
      await onScreen('roomNone')
      pushServer(qbqProcess(['RESULTS', 'RESULTS', 'ONGOING'], [4, 1, 0]))
      await onScreen('roomQuestion')
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Question 3')
    })

    it('a vote cast from another device meanwhile: pressing "Emet el vot" re-checks first and ends on frame 3, not an error', async () => {
      server.process = qbqProcess(['ONGOING', 'PAUSED', 'PAUSED'])
      renderPage(server.process)
      await identify('roomQuestion')
      fireEvent.click(within(current()).getByDisplayValue('0'))
      await waitFor(() => expect(screen.getByTestId('voter-cast')).not.toHaveAttribute('aria-disabled'))
      // The other device voted; this page has not heard of it (no focus, no poll).
      server.voted.add('q1')
      fireEvent.click(screen.getByTestId('voter-cast'))
      await onScreen('roomVoted')
      expect(screen.queryByRole('alert')).toBeNull()
      // It says the vote on record came from elsewhere, not from this press.
      expect(await screen.findByText('voter.room.voted_elsewhere')).toBeInTheDocument()
      // Nothing of this device's answer was sent.
      expect(server.batches).toEqual([])
    })

    it.each([
      { sendsVotableNow: true, batches: [] as string[][] },
      { sendsVotableNow: false, batches: [['q1']] },
    ])(
      'a question that closes as it is cast, the check sending votableNow: $sendsVotableNow, is 3c',
      async ({ sendsVotableNow, batches }) => {
        server.sendsVotableNow = sendsVotableNow
        server.process = qbqProcess(['ONGOING', 'PAUSED', 'PAUSED'])
        renderPage(server.process)
        await identify('roomQuestion')
        fireEvent.click(within(current()).getByDisplayValue('0'))
        await waitFor(() => expect(screen.getByTestId('voter-cast')).not.toHaveAttribute('aria-disabled'))
        // The backend closed it; the page has not read it yet. Nothing is signed when the check says it is closed; without
        // that answer the CSP signs, refuses the batch, and the page reads the process again.
        server.process = qbqProcess(['RESULTS', 'PAUSED', 'PAUSED'], [2, 0, 0])
        fireEvent.click(screen.getByTestId('voter-cast'))
        await onScreen('roomMissed')
        expect(server.batches).toEqual(batches)
        expect(server.voted.size).toBe(0)
      }
    )

    it("keeps the SDK's sentence when the process is read again during the cast's re-check (defect 3)", async () => {
      server.process = qbqProcess(['ONGOING', 'PAUSED', 'PAUSED'])
      renderPage(server.process)
      await identify('roomQuestion')
      fireEvent.click(within(current()).getByDisplayValue('0'))
      await waitFor(() => expect(screen.getByTestId('voter-cast')).not.toHaveAttribute('aria-disabled'))
      // The organiser pauses the question on the server; the page has not read it yet, and the check is slow. A vote
      // keeps the paused question the frame's (a paused question reads as paused only with votes).
      server.process = qbqProcess(['PAUSED', 'PAUSED', 'PAUSED'], [1, 0, 0])
      server.checkDelay = 300
      fireEvent.click(screen.getByTestId('voter-cast'))
      await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('errors.vote_no_open_questions'))
      expect(server.batches).toEqual([])
    })

    // F (spec D4): the closed question this voter did not vote is on no screen.
    it('an open set of two is one screen: both questions, one cast of both answers, the closed one read-only', async () => {
      server.process = qbqProcess(['RESULTS', 'ONGOING', 'ONGOING'], [4, 0, 0], 'together')
      renderPage(server.process)
      await identify('roomAll')
      expect(within(current()).getByText('Question 1')).toBeInTheDocument()
      const [first, second] = within(current())
        .getAllByDisplayValue('0')
        .filter((input) => !(input as HTMLInputElement).disabled)
      fireEvent.click(first)
      expect(screen.getByTestId('voter-cast')).toHaveAttribute('aria-disabled', 'true')
      fireEvent.click(second)
      await waitFor(() => expect(screen.getByTestId('voter-cast')).not.toHaveAttribute('aria-disabled'))
      fireEvent.click(screen.getByTestId('voter-cast'))
      await waitFor(() => expect(server.batches).toEqual([['q2', 'q3']]), { timeout: 4000 })
      expect(current()).toHaveAttribute('data-screen', 'roomAll')
    })
  })

  it('every question on one screen: the closed and paused ones register no answer, and only the open one is cast', async () => {
    const process = qbqProcess(['RESULTS', 'ONGOING', 'PAUSED'], [4, 0, 1])
    process.questions.forEach((question) => (question.metadata = { voterLayout: 'together', voterQuestions: 'all' }))
    server.process = process
    server.voted.add('q1')
    renderPage(server.process)
    await identify('roomAll')
    // The SDK's form seeds every question's value with '' on load, so registration is read from react-hook-form's
    // `_fields`: only the open question has a field, the read-only ones are drawn without one.
    expect(Object.keys(form.current?.fmethods.control._fields ?? {})).toEqual(['1'])
    fireEvent.click(
      within(current())
        .getAllByDisplayValue('0')
        .find((input) => !(input as HTMLInputElement).disabled)!
    )
    await waitFor(() => expect(screen.getByTestId('voter-cast')).not.toHaveAttribute('aria-disabled'))
    fireEvent.click(screen.getByTestId('voter-cast'))
    await waitFor(() => expect(server.voted.has('q2')).toBe(true), { timeout: 4000 })
    expect(server.batches).toEqual([['q2']])
    expect(form.current?.fmethods.getValues()).toMatchObject({ '0': '', '2': '' })
    expect(current()).toHaveAttribute('data-screen', 'roomAll')
  })

  it('browsing every question one per screen: a paused question reads disabled and registers no answer', async () => {
    const process = qbqProcess(['RESULTS', 'ONGOING', 'PAUSED'], [4, 0, 1])
    process.questions.forEach((question) => (question.metadata = { voterQuestions: 'all' }))
    server.process = process
    renderPage(server.process)
    await identify('roomQuestion')
    fireEvent.click(screen.getByRole('button', { name: 'voter.room.read_next' }))
    await onScreen('roomRead')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Question 3')
    const options = within(current()).getAllByRole('radio')
    expect(options).toHaveLength(2)
    for (const option of options) expect(option).toBeDisabled()
    // The open question's field may outlive its screen; the read-only one never gets one.
    expect(Object.keys(form.current?.fmethods.control._fields ?? {})).not.toContain('2')
    expect(server.batches).toEqual([])
  })

  describe('a dropped answer', () => {
    // The open pair, answered in the stepped form: each single choice moves on, then the review arms its button.
    const answerBoth = async () => {
      server.process = qbqProcess(['ONGOING', 'ONGOING', 'PAUSED'])
      renderPage(server.process)
      await identify('question')
      fireEvent.click(within(current()).getByDisplayValue('0'))
      await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Question 2'))
      fireEvent.click(within(current()).getByDisplayValue('0'))
      await onScreen('review')
      await waitFor(() => expect(screen.getByTestId('voter-cast')).toBeEnabled(), { timeout: 4000 })
    }

    it('a question of the pair closes as it is cast: the rest is cast and the frame says the other was not counted', async () => {
      await answerBoth()
      // The backend closed question 1; the page has not read it yet, so the SDK's own check finds it closed.
      server.process = qbqProcess(['RESULTS', 'ONGOING', 'PAUSED'])
      fireEvent.click(screen.getByTestId('voter-cast'))
      // The page reads the process again on its own, so the frame follows the cast without a poll.
      await onScreen('roomVoted')
      expect(server.batches).toEqual([['q2']])
      expect([...server.voted]).toEqual(['q2'])
      expect(screen.queryByRole('alert')).toBeNull()
      expect(screen.getByText('errors.vote_dropped_question')).toBeInTheDocument()
    })

    it('the other question of the pair closes as it is cast: the first one is cast and named as not counted', async () => {
      await answerBoth()
      server.process = qbqProcess(['ONGOING', 'RESULTS', 'PAUSED'])
      fireEvent.click(screen.getByTestId('voter-cast'))
      await onScreen('roomVoted')
      expect(server.batches).toEqual([['q1']])
      expect([...server.voted]).toEqual(['q1'])
      expect(screen.getByText('errors.vote_dropped_question')).toBeInTheDocument()
    })

    it('a question of the pair the check reads as not votable now is left out, and the frame that follows says so', async () => {
      await answerBoth()
      // q1 is still open on the process read, but the check says it cannot be voted now: q2 is cast alone.
      server.notVotable = { q1: 'unavailable' }
      fireEvent.click(screen.getByTestId('voter-cast'))
      await onScreen('roomQuestion')
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Question 1')
      expect(server.batches).toEqual([['q2']])
      expect(await screen.findByText('errors.vote_dropped_question_not_votable')).toBeInTheDocument()
    })

    it('the notice follows the pair through the frames after its cast, and not onto a question outside it', async () => {
      await answerBoth()
      server.process = qbqProcess(['RESULTS', 'ONGOING', 'PAUSED'])
      fireEvent.click(screen.getByTestId('voter-cast'))
      await onScreen('roomVoted')
      expect(server.batches).toEqual([['q2']])
      pushServer(qbqProcess(['RESULTS', 'RESULTS', 'PAUSED'], [4, 0, 0]))
      await waitFor(() => expect(screen.getByText('errors.vote_dropped_question')).toBeInTheDocument())
      pushServer(qbqProcess(['RESULTS', 'RESULTS', 'ONGOING'], [4, 1, 0]))
      await onScreen('roomQuestion')
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Question 3')
      expect(screen.queryByText(/errors\.vote_dropped/)).toBeNull()
    })

    it('a pair that stays open is cast whole, with nothing said as not counted', async () => {
      await answerBoth()
      fireEvent.click(screen.getByTestId('voter-cast'))
      await onScreen('roomVoted')
      expect(server.batches).toEqual([['q1', 'q2']])
      expect(screen.queryByText(/errors\.vote_dropped/)).toBeNull()
    })
  })
})
