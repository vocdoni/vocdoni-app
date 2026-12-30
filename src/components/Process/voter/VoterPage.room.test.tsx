import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { VotingProcessResponse } from '@vocdoni/api-types'
import { electionQueryKeys } from '@vocdoni/react-components'
import { QueryClient } from '@tanstack/react-query'
import { AllProviders, createTestQueryClient } from '~src/test-utils'
import type { ProcessBrand } from '~utils/process-brand'
import { VOTER_CAST_ARM_MS } from './live'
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
  /** Questions the CSP signed: the check reads them signed, and sign-info lists the nullifier this browser stored. */
  signed: new Set<string>(),
  /** Nullifiers sign-info lists besides those: a vote cast from another device. */
  consumed: {} as Record<string, string>,
  /** Questions whose vote the relay refuses. */
  refused: new Set<string>(),
  /** The size of each relay request, in order. */
  relays: [] as number[],
  /** The relay answers 502, and from then on the check 503: the connection went down during the cast. */
  offline: false,
  checkDown: false,
  /** While set, every check waits in `heldChecks` until the test releases it. */
  holdChecks: false,
  heldChecks: [] as (() => void)[],
}
const votableOf = (id: string) =>
  id in server.notVotable
    ? { votableNow: false, reason: server.notVotable[id] }
    : votableNowOf(server.process.questions.find((q) => q.id === id)?.status as Status)
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
let lastBatch: string[] = []
// The nullifier the SDK stored in this browser for a question's signed vote (its key names the question's upstream id).
const storedNullifierOf = (id: string) => {
  const upstreamId = Object.keys(QUESTION_OF).find((key) => QUESTION_OF[key] === id)!
  const key = Object.keys(window.sessionStorage).find((entry) => entry.includes(upstreamId))
  return key ? (JSON.parse(window.sessionStorage.getItem(key)!) as { nullifier: string }).nullifier : undefined
}

const fetchStub = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const request = input instanceof Request ? input : new Request(String(input), init)
  const { pathname } = new URL(request.url)
  if (request.method === 'GET' && pathname === '/processes/p1') return json(200, server.process)
  if (pathname === '/processes/p1/results') return json(404, { error: 'none' })
  if (pathname === '/processes/p1/auth/0') return json(200, { authToken: 'tok' })
  if (pathname === '/processes/p1/check') {
    await new Promise((resolve) => setTimeout(resolve, server.checkDelay))
    if (server.holdChecks) await new Promise<void>((resolve) => server.heldChecks.push(resolve))
    if (server.checkDown) return json(503, { error: 'unavailable' })
    return json(200, {
      belongsToProcess: true,
      questions: ['q1', 'q2', 'q3'].map((id, i) => ({
        questionId: id,
        upstreamId: hex(String(i + 1)),
        canVote: true,
        hasVoted: server.voted.has(id),
        hasSigned: server.voted.has(id) || server.signed.has(id) || id in server.consumed,
        ...(server.sendsVotableNow ? votableOf(id) : {}),
      })),
    })
  }
  if (pathname === '/processes/p1/sign-info') {
    const stored = [...server.signed].map((id) => ({ questionId: id, nullifier: storedNullifierOf(id) }))
    const elsewhere = Object.entries(server.consumed).map(([id, nullifier]) => ({ questionId: id, nullifier }))
    return json(200, { consumed: [...stored, ...elsewhere] })
  }
  if (pathname === '/processes/p1/sign-batch') {
    const body = JSON.parse(await request.text())
    const ballots = body.ballots as { upstreamId: string }[]
    const ids = ballots.map((b) => QUESTION_OF[b.upstreamId])
    server.batches.push(ids)
    const closed = ids.findIndex((id) => server.process.questions.find((q) => q.id === id)?.status !== 'ONGOING')
    if (closed >= 0) {
      return json(401, { error: `question is not open for voting: at index ${closed}`, code: 40001 })
    }
    ids.forEach((id) => server.signed.add(id))
    return json(200, {
      signatures: ballots.map((ballot) => ({
        upstreamId: ballot.upstreamId,
        signature: `0x${'1b'.repeat(65)}`,
        weight: '01',
      })),
    })
  }
  if (pathname === '/votes') {
    if (server.offline) {
      server.checkDown = true
      return json(502, { error: 'bad gateway' })
    }
    const { votes } = JSON.parse(await request.text()) as { votes: { txPayload: string }[] }
    server.relays.push(votes.length)
    // A vote transaction carries its question's upstream id in its bytes.
    lastBatch = votes.map(
      ({ txPayload }) => QUESTION_OF[Object.keys(QUESTION_OF).find((key) => txPayload.includes(key))!]
    )
    return json(200, { jobId: 'job-1' })
  }
  if (pathname === '/jobs/job-1') {
    lastBatch.filter((id) => !server.refused.has(id)).forEach((id) => server.voted.add(id))
    return json(200, {
      jobId: 'job-1',
      type: 'relay_votes',
      status: 'completed',
      result: {
        votes: lastBatch.map((id) =>
          server.refused.has(id)
            ? { status: 'failed', error: 'relay refused' }
            : { status: 'completed', voteID: `vote-${id}` }
        ),
      },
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
  server.signed = new Set()
  server.consumed = {}
  server.refused = new Set()
  server.relays = []
  server.offline = false
  server.checkDown = false
  server.holdChecks = false
  server.heldChecks = []
  window.sessionStorage.clear()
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

// Releases each held check in its own act(), so React renders what the SDK published before the next one answers, as
// a browser does while a check is on the network.
const releaseChecks = async () => {
  for (let turn = 0; turn < 30; turn++) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50)
    })
    const release = server.heldChecks.shift()
    if (release) await act(async () => release())
  }
  server.holdChecks = false
  server.heldChecks.splice(0).forEach((release) => release())
}
const heading = () => screen.getByRole('heading', { level: 1 })
const radios = () => Array.from(current().querySelectorAll<HTMLInputElement>('input[type="radio"]'))

describe('the walk on the real SDK', () => {
  const armed = async () => {
    await act(() => vi.advanceTimersByTimeAsync(VOTER_CAST_ARM_MS))
    await waitFor(() => expect(screen.getByTestId('voter-cast')).not.toHaveAttribute('aria-disabled'))
  }
  // A failed cast has settled once its sentence shows.
  const failedShown = () =>
    waitFor(() => expect(within(current()).getAllByRole('alert').length).toBeGreaterThan(0), { timeout: 4000 })
  const back = async (title: string) => {
    const previous = within(current()).getByRole('button', { name: 'voter.room.read_prev' })
    await waitFor(() => expect(previous).toBeEnabled())
    fireEvent.click(previous)
    await waitFor(() => expect(heading()).toHaveTextContent(title))
  }

  it('identifies first and lands on the summary while no question is open; one that opens does not move the voter', async () => {
    renderPage(server.process)
    await identify('summary')
    pushServer(qbqProcess(['ONGOING', 'PAUSED', 'PAUSED']))
    // The summary offers "Vote" on the question that opened, and stays on screen.
    await waitFor(() =>
      expect(within(current()).getByRole('button', { name: 'voter.room.vote_question' })).toBeInTheDocument()
    )
    expect(current()).toHaveAttribute('data-screen', 'summary')
    // Let the re-reads the change started settle inside the test.
    await act(() => new Promise((resolve) => setTimeout(resolve, 200)))
  })

  it('walks every question: abstaining sends nothing, a question not open reads with "Next", then the summary', async () => {
    server.process = qbqProcess(['ONGOING', 'PAUSED', 'PAUSED'])
    renderPage(server.process)
    await identify('question')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Question 1')
    fireEvent.click(within(current()).getByRole('button', { name: 'voter.walk.abstain' }))
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Question 2'))
    expect(current()).toHaveAttribute('data-votable', 'false')
    fireEvent.click(within(current()).getByRole('button', { name: 'voter.walk.next' }))
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Question 3'))
    fireEvent.click(within(current()).getByRole('button', { name: 'voter.walk.to_summary' }))
    await onScreen('summary')
    expect(server.batches).toEqual([])
  })

  it('keeps the chosen answer across a pause: the question turns read-only in place, then votable again', async () => {
    server.process = qbqProcess(['ONGOING', 'PAUSED', 'PAUSED'])
    renderPage(server.process)
    await identify('question')
    fireEvent.click(within(current()).getByDisplayValue('1'))
    pushServer(qbqProcess(['PAUSED', 'PAUSED', 'PAUSED'], [3, 0, 0]))
    await waitFor(() => expect(current()).toHaveAttribute('data-votable', 'false'))
    expect(screen.queryByTestId('voter-cast')).toBeNull()
    pushServer(qbqProcess(['ONGOING', 'PAUSED', 'PAUSED'], [3, 0, 0]))
    await waitFor(() => expect(within(current()).getByDisplayValue('1')).toBeChecked())
    // Let the re-reads the change started settle inside the test.
    await act(() => new Promise((resolve) => setTimeout(resolve, 200)))
  })

  it('unchooses the chosen option when it is pressed again, and "Vote" turns off', async () => {
    server.process = qbqProcess(['ONGOING', 'PAUSED', 'PAUSED'])
    renderPage(server.process)
    await identify('question')
    const yes = within(current()).getByDisplayValue('0')
    fireEvent.click(yes)
    await armed()
    expect(yes).toBeChecked()
    // Pressed on the card's text, as a voter taps the option.
    fireEvent.click(within(current()).getByText('Yes 1'))
    await waitFor(() => expect(yes).not.toBeChecked())
    expect(radios().some((input) => input.checked)).toBe(false)
    expect(form.current?.fmethods.getValues()).toMatchObject({ '0': '' })
    expect(screen.getByTestId('voter-cast')).toHaveAttribute('aria-disabled')
    // Chosen again, "Vote" is on at once, as for any choice made once the screen is armed.
    fireEvent.click(yes)
    await armed()
    expect(server.batches).toEqual([])
  })

  it('abstaining clears the answer chosen on that question, and no other', async () => {
    server.process = qbqProcess(['ONGOING', 'ONGOING', 'PAUSED'])
    renderPage(server.process)
    await identify('question')
    fireEvent.click(within(current()).getByDisplayValue('1'))
    fireEvent.click(within(current()).getByRole('button', { name: 'voter.walk.abstain' }))
    await waitFor(() => expect(heading()).toHaveTextContent('Question 2'))
    expect(form.current?.fmethods.getValues()).toMatchObject({ '0': '' })
    fireEvent.click(within(current()).getByDisplayValue('0'))
    await back('Question 1')
    expect(radios().some((input) => input.checked)).toBe(false)
    // Past the arming delay: "Vote" stays off because nothing is chosen.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    expect(screen.getByTestId('voter-cast')).toHaveAttribute('aria-disabled')
    expect(form.current?.fmethods.getValues()).toMatchObject({ '0': '', '1': '0' })
    expect(server.batches).toEqual([])
  })

  it('one screen: pressing a chosen option unchooses it, and the cast is off once none is chosen', async () => {
    const process = qbqProcess(['ONGOING', 'ONGOING', 'PAUSED'])
    process.questions.forEach((question) => (question.metadata = { voterLayout: 'together', voterQuestions: 'all' }))
    server.process = process
    renderPage(server.process)
    await identify('roomAll')
    const [first, second] = within(current())
      .getAllByDisplayValue('0')
      .filter((input) => !(input as HTMLInputElement).disabled)
    fireEvent.click(first)
    fireEvent.click(second)
    await armed()
    fireEvent.click(first)
    await waitFor(() => expect(first).not.toBeChecked())
    expect(second).toBeChecked()
    expect(form.current?.fmethods.getValues()).toMatchObject({ '0': '', '1': '0' })
    // The question left empty is an abstention: the other one can still be cast.
    expect(screen.getByTestId('voter-cast')).not.toHaveAttribute('aria-disabled')
    fireEvent.click(second)
    await waitFor(() => expect(second).not.toBeChecked())
    expect(screen.getByTestId('voter-cast')).toHaveAttribute('aria-disabled')
    expect(server.batches).toEqual([])
  })

  it('shows no results while the vote runs', async () => {
    server.process = qbqProcess(['RESULTS', 'ONGOING', 'PAUSED'], [4, 1, 0])
    renderPage(server.process)
    await onScreen('identify')
    fireEvent.click(screen.getByTestId('voter-show-results'))
    await onScreen('results')
    expect(screen.getByText(/voter\.results\.hidden_help/)).toBeInTheDocument()
  })

  it('a returning voter whose open question is on chain lands on the summary', async () => {
    server.process = qbqProcess(['ONGOING', 'PAUSED', 'PAUSED'])
    server.voted.add('q1')
    renderPage(server.process)
    await identify('summary')
  })

  describe('casting', () => {
    it('casts the open question alone, and the last votable one ends on the summary', async () => {
      server.process = qbqProcess(['RESULTS', 'ONGOING', 'PAUSED'], [4, 0, 0])
      renderPage(server.process)
      await identify('question')
      fireEvent.click(within(current()).getByDisplayValue('0'))
      await armed()
      fireEvent.click(screen.getByTestId('voter-cast'))
      await onScreen('summary')
      expect(server.batches).toEqual([['q2']])
    })

    it('a cast with another question open moves to the next question', async () => {
      server.process = qbqProcess(['ONGOING', 'ONGOING', 'PAUSED'])
      renderPage(server.process)
      await identify('question')
      fireEvent.click(within(current()).getByDisplayValue('0'))
      await armed()
      fireEvent.click(screen.getByTestId('voter-cast'))
      await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Question 2'))
      expect(current()).toHaveAttribute('data-votable', 'true')
      expect(server.batches).toEqual([['q1']])
    })

    it('a vote cast from another device meanwhile: nothing is sent and no error shows', async () => {
      server.process = qbqProcess(['ONGOING', 'PAUSED', 'PAUSED'])
      renderPage(server.process)
      await identify('question')
      fireEvent.click(within(current()).getByDisplayValue('0'))
      await armed()
      // The other device voted; this page has not heard of it (no focus, no poll).
      server.voted.add('q1')
      fireEvent.click(screen.getByTestId('voter-cast'))
      await waitFor(() => expect(current()).toHaveAttribute('data-votable', 'false'))
      expect(screen.queryByRole('alert')).toBeNull()
      expect(server.batches).toEqual([])
      // Let the re-reads the change started settle inside the test.
      await act(() => new Promise((resolve) => setTimeout(resolve, 200)))
    })

    it("a vote cast from another device whose code the SDK recovers is not this device's", async () => {
      server.process = qbqProcess(['ONGOING', 'PAUSED', 'PAUSED'])
      renderPage(server.process)
      await identify('question')
      fireEvent.click(within(current()).getByDisplayValue('0'))
      await armed()
      // The other device's vote is on chain, and sign-info lists its nullifier, which the SDK takes as the vote id.
      server.voted.add('q1')
      server.consumed = { q1: hex('a') }
      server.holdChecks = true
      fireEvent.click(screen.getByTestId('voter-cast'))
      await releaseChecks()
      await waitFor(() => expect(current()).toHaveAttribute('data-votable', 'false'))
      expect(heading()).toHaveTextContent('Question 1')
      expect(within(current()).getByText('voter.room.voted_elsewhere')).toBeInTheDocument()
      expect(radios().map((input) => input.checked)).toEqual([false, false])
      expect(server.batches).toEqual([])
    })

    it.each([
      ['in one act()', false],
      ['with a render between the checks', true],
    ])(
      'a stored vote of another question refused with this cast leaves this question landed (%s)',
      async (_timing, held) => {
        server.process = qbqProcess(['ONGOING', 'ONGOING', 'PAUSED'])
        renderPage(server.process)
        await identify('question')
        fireEvent.click(within(current()).getByRole('button', { name: 'voter.walk.abstain' }))
        await waitFor(() => expect(heading()).toHaveTextContent('Question 2'))
        // Question 2's vote is refused, so its signed vote stays stored, and every later cast sends it again.
        fireEvent.click(within(current()).getByDisplayValue('0'))
        await armed()
        server.refused.add('q2')
        fireEvent.click(screen.getByTestId('voter-cast'))
        await failedShown()
        await back('Question 1')
        fireEvent.click(within(current()).getByDisplayValue('1'))
        await armed()
        if (held) {
          server.holdChecks = true
          fireEvent.click(screen.getByTestId('voter-cast'))
          await releaseChecks()
        } else {
          await act(async () => {
            fireEvent.click(screen.getByTestId('voter-cast'))
            await vi.advanceTimersByTimeAsync(5000)
          })
        }
        await waitFor(() => expect(heading()).toHaveTextContent('Question 2'))
        expect(server.relays).toEqual([1, 2])
        expect(within(current()).getByRole('button', { name: 'voter.review.retry' })).toBeVisible()
        await back('Question 1')
        expect(within(current()).getByText('voter.room.state.voted')).toBeInTheDocument()
        expect(radios().map((input) => input.checked)).toEqual([false, true])
        expect(within(current()).queryByText('voter.room.voted_elsewhere')).toBeNull()
      }
    )

    it('a relay that fails keeps the voter on the question with the SDK\'s sentence, and "Try again" sends the stored vote again', async () => {
      server.process = qbqProcess(['ONGOING', 'ONGOING', 'PAUSED'])
      renderPage(server.process)
      await identify('question')
      fireEvent.click(within(current()).getByDisplayValue('0'))
      await armed()
      server.refused.add('q1')
      fireEvent.click(screen.getByTestId('voter-cast'))
      await failedShown()
      expect(heading()).toHaveTextContent('Question 1')
      expect(current()).toHaveAttribute('data-votable', 'true')
      expect(within(current()).getByRole('button', { name: 'voter.walk.next' })).toBeInTheDocument()
      expect(within(current()).queryByRole('button', { name: 'voter.walk.abstain' })).toBeNull()
      server.refused.clear()
      await armed()
      fireEvent.click(within(current()).getByRole('button', { name: 'voter.review.retry' }))
      await waitFor(() => expect(heading()).toHaveTextContent('Question 2'), { timeout: 4000 })
      expect(server.relays).toEqual([1, 1])
      expect(server.batches).toEqual([['q1']])
      await back('Question 1')
      expect(within(current()).getByText('voter.room.state.voted')).toBeInTheDocument()
      expect(radios().map((input) => input.checked)).toEqual([true, false])
    })

    it('offline while sending: the screen stays on sending, then the cast lands', async () => {
      server.process = qbqProcess(['ONGOING', 'ONGOING', 'PAUSED'])
      renderPage(server.process)
      await identify('question')
      fireEvent.click(within(current()).getByDisplayValue('0'))
      await armed()
      server.offline = true
      fireEvent.click(screen.getByTestId('voter-cast'))
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000)
      })
      expect(current()).toHaveAttribute('data-screen', 'sending')
      // The connection is back, and the check finds the vote on chain.
      server.offline = false
      server.checkDown = false
      server.voted.add('q1')
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5000)
      })
      await waitFor(() => expect(heading()).toHaveTextContent('Question 2'), { timeout: 4000 })
      await back('Question 1')
      expect(within(current()).getByText('voter.room.state.voted')).toBeInTheDocument()
      expect(radios().map((input) => input.checked)).toEqual([true, false])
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
      await act(() => vi.advanceTimersByTimeAsync(VOTER_CAST_ARM_MS))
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

  // A secret question whose keykeepers have not published its keys: the SDK lists it as waiting, and vote() refuses a
  // call that holds it. `published` is the same question once they are.
  const secretKeys = (process: VotingProcessResponse, index: number, published: boolean) => {
    const question = process.questions[index]
    question.secretUntilTheEnd = true
    question.encryptionKeys = published ? [{ index: 0, key: hex('3') }] : undefined
    return process
  }

  it('a question waiting for its keys: "Vote" is off with the reason, and on with the answer kept once they come', async () => {
    server.process = secretKeys(qbqProcess(['ONGOING', 'PAUSED', 'PAUSED']), 0, false)
    renderPage(server.process)
    await identify('question')
    const yes = within(current()).getByDisplayValue('0')
    fireEvent.click(yes)
    yes.focus()
    // Past the arming delay, so "off" is the waiting and not the delay.
    await act(() => vi.advanceTimersByTimeAsync(VOTER_CAST_ARM_MS))
    expect(screen.getByTestId('voter-cast')).toHaveAttribute('aria-disabled')
    expect(screen.getByTestId('voter-cast')).toHaveAccessibleDescription('voter.room.awaiting_keys')
    expect(current()).not.toHaveTextContent('voter.room.will_vote')
    pushServer(secretKeys(qbqProcess(['ONGOING', 'PAUSED', 'PAUSED']), 0, true))
    await armed()
    expect(screen.queryByText('voter.room.awaiting_keys')).toBeNull()
    expect(yes).toBeChecked()
    expect(yes).toHaveFocus()
  })

  it('one screen: a waiting question answered holds the cast until its keys come, and keeps both answers', async () => {
    const process = secretKeys(qbqProcess(['ONGOING', 'ONGOING', 'PAUSED']), 0, false)
    process.questions.forEach((question) => (question.metadata = { voterLayout: 'together', voterQuestions: 'all' }))
    server.process = process
    renderPage(server.process)
    await identify('roomAll')
    const [first, second] = within(current())
      .getAllByDisplayValue('0')
      .filter((input) => !(input as HTMLInputElement).disabled)
    fireEvent.click(first)
    fireEvent.click(second)
    await act(() => vi.advanceTimersByTimeAsync(VOTER_CAST_ARM_MS))
    expect(screen.getByTestId('voter-cast')).toHaveAttribute('aria-disabled')
    expect(screen.getByTestId('voter-cast')).toHaveAccessibleDescription('voter.room.awaiting_keys')
    pushServer(secretKeys(qbqProcess(['ONGOING', 'ONGOING', 'PAUSED']), 0, true))
    await armed()
    expect(first).toBeChecked()
    expect(second).toBeChecked()
    expect(server.batches).toEqual([])
  })

  it('the open set: a waiting question answered holds the cast until its keys come, and keeps both answers', async () => {
    // A vote that did not start paused, with every question open.
    const open = (published: boolean): VotingProcessResponse => ({
      ...secretKeys(qbqProcess(['ONGOING', 'ONGOING'], undefined, 'together'), 0, published),
      initialStatus: undefined,
    })
    server.process = open(false)
    renderPage(server.process)
    await identify('roomSet')
    const [first, second] = within(current()).getAllByDisplayValue('0')
    fireEvent.click(first)
    fireEvent.click(second)
    await act(() => vi.advanceTimersByTimeAsync(VOTER_CAST_ARM_MS))
    expect(screen.getByTestId('voter-cast')).toHaveAttribute('aria-disabled')
    expect(screen.getByTestId('voter-cast')).toHaveAccessibleDescription('voter.room.awaiting_keys')
    pushServer(open(true))
    await armed()
    expect(screen.queryByText('voter.room.awaiting_keys')).toBeNull()
    expect(first).toBeChecked()
    expect(second).toBeChecked()
  })

  it('one screen: a waiting question left empty is an abstention, and the other one is cast', async () => {
    const process = secretKeys(qbqProcess(['ONGOING', 'ONGOING', 'PAUSED']), 0, false)
    process.questions.forEach((question) => (question.metadata = { voterLayout: 'together', voterQuestions: 'all' }))
    server.process = process
    renderPage(server.process)
    await identify('roomAll')
    const second = within(current())
      .getAllByDisplayValue('0')
      .filter((input) => !(input as HTMLInputElement).disabled)[1]
    fireEvent.click(second)
    await armed()
    fireEvent.click(screen.getByTestId('voter-cast'))
    await waitFor(() => expect(server.voted.has('q2')).toBe(true), { timeout: 4000 })
    expect(server.batches).toEqual([['q2']])
  })
})
