import userEvent from '@testing-library/user-event'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { VotingProcessResponse } from '@vocdoni/api-types'
import { certAuthStorageKey } from '@vocdoni/api-client'
import { electionQueryKeys } from '@vocdoni/react-components'
import { focusManager, QueryClient } from '@tanstack/react-query'
import { voteNullifier } from '@vocdoni/api-voting'
import i18n from 'i18next'
import { hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { buildAppEnv } from '~src/app-env-build'
import { resetCertAuthStore } from '@vocdoni/react-providers/test-utils'
import { AllProviders, createTestQueryClient } from '~src/test-utils'
import type { ProcessBrand } from '~utils/process-brand'
import { VOTER_CAST_ARM_MS } from './live'
import type { VoterScreenKind } from './voter-flow'
import { VoterServerNow } from './VoterFlowProvider'
import { VoterPage } from './VoterPage'
import { showsLegalNotice } from './VoterView'

// The real SDK (providers, question form and fields): only the network is faked. The setup file stubs
// react-components' hooks for component tests; this suite needs the real ones.
vi.mock('@vocdoni/react-components', async (importOriginal) => importOriginal())

const NOW = Date.UTC(2026, 5, 15, 10, 0, 0)
const hex = (c: string) => c.repeat(64)
const brand: ProcessBrand = { branded: false, name: 'Ateneu' }

type Status = 'ONGOING' | 'PAUSED' | 'CANCELED' | 'ENDED' | 'RESULTS'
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
  metadata: { voterLayout: 'oneByOne' },
  results: { voteCount, maxVoters: 10, finalResults: status === 'RESULTS', results: [] },
})
const makeProcess = ({
  status = 'ONGOING' as Status,
  startDate = '2026-06-01T00:00:00.000Z',
  endDate = '2026-12-01T00:00:00.000Z',
  voteCount = 0,
  secret = false,
} = {}) =>
  ({
    id: 'p1',
    orgAddress: 'abc',
    chainId: 'vocdoni/TEST/1',
    title: { default: 'Assemblea' },
    description: { default: '' },
    header: '',
    published: true,
    startDate,
    endDate,
    census: { authFields: ['memberNumber'], twoFaFields: [], weighted: false, anonymous: false },
    questions: [single(1, status, voteCount, secret), single(2, status, voteCount, secret)],
  }) as unknown as VotingProcessResponse

// The fake backend: what GET /processes/p1 answers, and how the cast endpoints behave.
const QUESTION_OF: Record<string, string> = { [hex('1')]: 'q1', [hex('2')]: 'q2' }
const server = {
  process: makeProcess(),
  votes: 'ok' as 'ok' | 'reject',
  /** `partial`: the next relay lands question 1 and fails question 2, then relays behave as `done`. */
  jobs: 'done' as 'done' | 'hold' | 'partial',
  voted: false,
  /** Questions on chain one by one (a partial cast). */
  votedQuestions: new Set<string>(),
  /** Questions the CSP signed, with the nullifier sign-info reports for them. */
  signed: {} as Record<string, string>,
  /** The questions of the last signed batch: what the next relay carries, and lands. */
  batch: [] as string[],
  /** What the membership check answers once the voter has identified: `empty` lists no question. */
  check: 'ok' as 'ok' | 'empty' | 'unauthorized',
  /** The connection drops right after the batch is relayed. */
  dropAfterRelay: false,
  offline: false,
  /** Questions the check reads as not votable now, with the reason it gives. */
  notVotable: {} as Record<string, string>,
}
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
let releaseJob: (() => void) | undefined
// When set, the step-0 request waits for it: a sign-in whose contact is still being sent.
let holdAuth0: Promise<void> | undefined

const fetchStub = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const request = input instanceof Request ? input : new Request(String(input), init)
  const { pathname } = new URL(request.url)
  if (request.method === 'GET' && pathname === '/processes/p1') return json(200, server.process)
  if (pathname === '/processes/p1/results') return json(404, { error: 'none' })
  if (pathname === '/processes/p1/auth/0') {
    await holdAuth0
    return json(200, { authToken: 'tok' })
  }
  if (pathname === '/processes/p1/auth/1') return json(200, { authToken: 'tok' })
  if (server.offline) throw new TypeError('Failed to fetch')
  if (pathname === '/processes/p1/check') {
    if (server.check === 'unauthorized') return json(401, { error: 'session expired', code: 40100 })
    return json(200, {
      belongsToProcess: true,
      questions: (server.check === 'empty' ? [] : ['q1', 'q2']).map((id, i) => ({
        questionId: id,
        upstreamId: hex(String(i + 1)),
        canVote: true,
        hasVoted: server.voted || server.votedQuestions.has(id),
        hasSigned: server.voted || id in server.signed,
        votableNow: !(id in server.notVotable),
        reason: server.notVotable[id],
      })),
    })
  }
  if (pathname === '/processes/p1/sign-info') {
    const consumed = Object.entries(server.signed).map(([questionId, nullifier]) => ({ questionId, nullifier }))
    return json(200, { consumed })
  }
  if (pathname === '/processes/p1/sign-batch') {
    const body = JSON.parse(await request.text())
    server.batch = body.ballots.map((ballot: { upstreamId: string }) => QUESTION_OF[ballot.upstreamId])
    for (const ballot of body.ballots as { upstreamId: string; address: string }[]) {
      try {
        server.signed[QUESTION_OF[ballot.upstreamId]] = voteNullifier(ballot.address, ballot.upstreamId)
      } catch (e) {}
    }
    return json(200, {
      signatures: body.ballots.map((ballot: { upstreamId: string }) => ({
        upstreamId: ballot.upstreamId,
        signature: `0x${'1b'.repeat(65)}`,
        weight: '01',
      })),
    })
  }
  if (pathname === '/votes') {
    if (server.votes === 'reject') return json(400, { error: 'queue full', code: 40000 })
    if (server.dropAfterRelay) server.offline = true
    return json(200, { jobId: 'job-1' })
  }
  if (pathname === '/jobs/job-1') {
    if (server.jobs === 'partial') {
      server.jobs = 'done'
      server.votedQuestions.add('q1')
      return json(200, {
        jobId: 'job-1',
        type: 'relay_votes',
        status: 'completed',
        result: {
          votes: [
            { status: 'completed', voteID: 'vote-1' },
            { status: 'failed', error: 'the chain refused it' },
          ],
        },
      })
    }
    if (server.jobs === 'hold') await new Promise<void>((resolve) => (releaseJob = resolve))
    // Only the questions the batch carried land: a question the SDK dropped from it is not on chain.
    for (const id of server.batch) server.votedQuestions.add(id)
    return json(200, {
      jobId: 'job-1',
      type: 'relay_votes',
      status: 'completed',
      result: {
        votes: server.batch.map((_id, index) => ({ status: 'completed', voteID: `vote-${index + 1}` })),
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
  server.process = makeProcess()
  server.votes = 'ok'
  server.jobs = 'done'
  server.voted = false
  server.votedQuestions = new Set()
  server.signed = {}
  server.batch = []
  server.check = 'ok'
  server.dropAfterRelay = false
  server.offline = false
  server.notVotable = {}
  queryClient = createTestQueryClient()
  focusManager.setFocused(undefined)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  releaseJob = undefined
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

const identify = async (memberNumber = '42') => {
  await onScreen('identify')
  fireEvent.change(within(current()).getByRole('textbox'), { target: { value: memberNumber } })
  fireEvent.click(within(current()).getByRole('checkbox', { hidden: true }))
  fireEvent.click(within(current()).getByRole('button', { name: 'voter.continue' }))
  await onScreen('question')
}
const choose = (question: number, value: number) => {
  const input = within(current()).getByDisplayValue(String(value)) as HTMLInputElement
  fireEvent.click(input)
  expect(input).toBeChecked()
  void question
}
// Answers question 1 and waits for its "Vote", which arms a moment after the question appears.
const answerFirst = async () => {
  choose(0, 1)
  await act(() => vi.advanceTimersByTimeAsync(VOTER_CAST_ARM_MS))
  await waitFor(() => expect(screen.getByTestId('voter-cast')).not.toHaveAttribute('aria-disabled'))
}
const signBatchCalls = () =>
  fetchStub.mock.calls.filter(([input]) =>
    (input instanceof Request ? input.url : String(input)).includes('sign-batch')
  )

/** The process with a tally on both questions: 6 and 3 of 9 voters unless told otherwise. */
const tallied = (process: VotingProcessResponse, { results = [['6', '3']], final = false, secret = false } = {}) =>
  ({
    ...process,
    questions: process.questions.map((question) => ({
      ...question,
      secretUntilTheEnd: secret,
      results: { ...question.results, voteCount: 9, results, finalResults: final },
    })),
  }) as VotingProcessResponse
const heading = () => screen.getByRole('heading', { level: 1 })
const firstBar = () => screen.getAllByRole('progressbar')[0]
const EARLIER = new Date(NOW - 60_000).toISOString()
const LATER = '2026-12-01T00:00:00.000Z'

describe('voter page transitions (AC4)', () => {
  it('the start instant passes: upcoming, then identify, with no reload', async () => {
    server.process = makeProcess({ startDate: new Date(NOW + 60_000).toISOString() })
    renderPage()
    await onScreen('upcoming')
    await act(() => vi.advanceTimersByTimeAsync(61_000))
    await onScreen('identify')
  })

  it('the end instant passes mid-ballot: closed, and the results are reachable, with no reload', async () => {
    server.process = makeProcess({ endDate: new Date(NOW + 120_000).toISOString() })
    renderPage()
    await identify()
    await act(() => vi.advanceTimersByTimeAsync(121_000))
    await onScreen('closed')
    fireEvent.click(within(current()).getByRole('button', { name: 'voter.results.show' }))
    await onScreen('results')
  })

  it('an end the organiser moves later reopens the ballot, and closes it again at the new end', async () => {
    server.process = makeProcess({ endDate: new Date(NOW + 120_000).toISOString() })
    renderPage()
    await identify()
    await act(() => vi.advanceTimersByTimeAsync(121_000))
    await onScreen('closed')
    pushServer(makeProcess({ endDate: new Date(NOW + 600_000).toISOString() }))
    await onScreen('question')
    await act(() => vi.advanceTimersByTimeAsync(601_000))
    await onScreen('closed')
  })

  it('a pause and a resume keep the answer: the question turns read-only, then votable again', async () => {
    renderPage()
    await identify()
    await answerFirst()
    pushServer(makeProcess({ status: 'PAUSED' }))
    await waitFor(() => expect(screen.queryByTestId('voter-cast')).toBeNull())
    pushServer(makeProcess({ status: 'ONGOING' }))
    await waitFor(() => expect(screen.getByTestId('voter-cast')).toBeEnabled())
    expect(within(current()).getByDisplayValue('1')).toBeChecked()
  })

  it('a cancel moves the question screen, once identified, to canceled', async () => {
    renderPage()
    await identify()
    pushServer(makeProcess({ status: 'CANCELED' }))
    await onScreen('canceled')
  })

  it('a confirmed vote goes from sending to the next question', async () => {
    server.jobs = 'hold'
    renderPage()
    await identify()
    await answerFirst()
    fireEvent.click(screen.getByTestId('voter-cast'))
    await onScreen('sending')
    await waitFor(() => expect(releaseJob).toBeDefined())
    act(() => releaseJob?.())
    await waitFor(() => expect(heading()).toHaveTextContent('Question 2'))
    expect(current()).toHaveAttribute('data-screen', 'question')
  })

  // On a phone "Vote" appears under the finger that tapped the step before it, inside the same tap.
  it('a tap on "Vote" as the question appears does not cast; a tap once it is armed does', async () => {
    renderPage()
    await identify()
    choose(0, 1)
    fetchStub.mockClear()
    fireEvent.click(screen.getByTestId('voter-cast'))
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(signBatchCalls()).toHaveLength(0)
    await act(() => vi.advanceTimersByTimeAsync(VOTER_CAST_ARM_MS))
    fireEvent.click(screen.getByTestId('voter-cast'))
    await waitFor(() => expect(heading()).toHaveTextContent('Question 2'))
    expect(signBatchCalls()).toHaveLength(1)
  })

  it('a poll that changes the results keeps the answer on screen', async () => {
    renderPage()
    await identify()
    choose(0, 1)
    pushServer(makeProcess({ voteCount: 7 }))
    await act(() => vi.advanceTimersByTimeAsync(2000))
    expect(within(current()).getByDisplayValue('1')).toBeChecked()
  })

  it('server-renders the identify screen in the brand of the vote, with the button off until hydration', () => {
    const logo = 'https://cdn.example/acme.svg'
    const html = renderToString(
      <AllProviders queryClient={queryClient}>
        <VoterPage id='p1' election={server.process} brand={{ branded: true, name: 'Acme', logo }} />
      </AllProviders>
    )
    expect(html).toContain('data-screen="identify"')
    expect(html).toContain(logo)
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled/)
  })
})

// A certificate census: the gateway sends the voter back to the voting page with its answer in the fragment.
const CERT_STATE = 's'.repeat(22)
const CERT_VERIFIER = 'v'.repeat(43)
const CERT_CODE = 'c'.repeat(43)
const certProcess = (twoFaFields: string[] = []) =>
  ({
    ...makeProcess(),
    census: { authFields: ['nationalId'], twoFaFields, weighted: false, anonymous: false, certAuth: true },
  }) as unknown as VotingProcessResponse
/** Lands on the voting page as the gateway sends the voter back, with the flow this tab started. */
const landOnCertReturn = (
  fragment: string,
  stored: object | null = { state: CERT_STATE, codeVerifier: CERT_VERIFIER }
) => {
  if (stored)
    sessionStorage.setItem(certAuthStorageKey('p1'), JSON.stringify({ ...stored, startedAt: NOW, loadId: 'this' }))
  window.history.replaceState(null, '', `/en/processes/p1#${fragment}`)
}
/** The JSON bodies sent to the endpoint whose path ends with `suffix`, in order. */
const bodiesTo = async (suffix: string) => {
  const bodies: Record<string, unknown>[] = []
  for (const [input, init] of fetchStub.mock.calls) {
    const request = input instanceof Request ? input : new Request(String(input), init)
    if (new URL(request.url).pathname.endsWith(suffix)) bodies.push(JSON.parse(await request.clone().text()))
  }
  return bodies
}

describe('voter page polling stops once the vote settles', () => {
  const processReads = () =>
    fetchStub.mock.calls.filter(([input]) => {
      const url = input instanceof Request ? input.url : String(input)
      return new URL(url).pathname === '/processes/p1'
    }).length

  it('a question-by-question vote with a never-opened question that has its final tally: reads final, stops polling', async () => {
    const endedAt = new Date(NOW - 60_000).toISOString()
    const settled = makeProcess({ endDate: EARLIER })
    server.process = {
      ...settled,
      initialStatus: 'PAUSED',
      questions: [
        {
          ...settled.questions[0],
          status: 'RESULTS',
          endedAt,
          results: { voteCount: 3, finalResults: true, results: [] },
        },
        {
          ...settled.questions[1],
          status: 'ENDED',
          endedAt,
          results: { voteCount: 0, finalResults: true, results: [] },
        },
      ],
    } as VotingProcessResponse
    renderPage()
    await onScreen('closed')
    fireEvent.click(within(current()).getByRole('button', { name: 'voter.results.show' }))
    await onScreen('results')
    expect(heading()).toHaveTextContent('voter.results.final_title')
    await act(() => vi.advanceTimersByTimeAsync(30_000))
    const reads = processReads()
    await act(() => vi.advanceTimersByTimeAsync(10 * 60_000))
    expect(processReads()).toBe(reads)
  })
})

describe('voter page certificate sign-in', () => {
  beforeEach(() => resetCertAuthStore())
  const renderCertPage = () =>
    render(
      <AllProviders queryClient={queryClient} appEnv={{ CERT_GATEWAY_URL: 'https://cert.test:15140' }}>
        <VoterPage id='p1' election={server.process} brand={brand} />
      </AllProviders>
    )

  it('redeems the gateway code at step 0 of an auth-only census, then reaches the first question', async () => {
    server.process = certProcess()
    landOnCertReturn(`certCode=${CERT_CODE}&state=${CERT_STATE}`)
    renderCertPage()

    await onScreen('question')
    expect(await bodiesTo('/processes/p1/auth/0')).toEqual([
      expect.objectContaining({ certCode: CERT_CODE, codeVerifier: CERT_VERIFIER }),
    ])
    expect(window.location.hash).toBe('')
    expect(sessionStorage.getItem(certAuthStorageKey('p1'))).toBeNull()
  })

  it('with 2FA: the contact goes with the code, then the code step confirms the voter', async () => {
    server.process = certProcess(['email'])
    landOnCertReturn(`certCode=${CERT_CODE}&state=${CERT_STATE}`)
    renderCertPage()

    await onScreen('identify')
    fireEvent.change(within(current()).getByRole('textbox', { name: /Email/ }), {
      target: { value: 'voter@example.com' },
    })
    fireEvent.click(within(current()).getByRole('button', { name: 'voter.continue' }))
    await onScreen('code')
    expect(await bodiesTo('/processes/p1/auth/0')).toEqual([
      expect.objectContaining({ certCode: CERT_CODE, codeVerifier: CERT_VERIFIER, email: 'voter@example.com' }),
    ])

    // Zag finds its boxes with an escaped id that jsdom's selector engine misses (see CertAuth's tests)
    const escape = vi.spyOn(CSS, 'escape').mockImplementation((value) => `"${value}"`)
    // typed digit by digit, as a voter does: the boxes take them and the code submits itself
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTimeAsync(ms) })
    await user.click(current().querySelector<HTMLInputElement>('input[data-part="input"]')!)
    await user.keyboard('123456')
    await onScreen('question')
    expect(await bodiesTo('/processes/p1/auth/1')).toHaveLength(1)
    escape.mockRestore()
  })

  it('with 2FA the contact stays on its step while it is sent', async () => {
    server.process = certProcess(['email'])
    landOnCertReturn(`certCode=${CERT_CODE}&state=${CERT_STATE}`)
    let release = () => undefined
    holdAuth0 = new Promise((resolve) => (release = resolve))
    try {
      renderCertPage()

      await onScreen('identify')
      fireEvent.change(within(current()).getByRole('textbox', { name: /Email/ }), {
        target: { value: 'voter@example.com' },
      })
      fireEvent.click(within(current()).getByRole('button', { name: 'voter.continue' }))
      await waitFor(async () => expect(await bodiesTo('/processes/p1/auth/0')).toHaveLength(1))

      expect(within(current()).getByRole('textbox', { name: /Email/ })).toBeInTheDocument()
      expect(within(current()).queryByText('csp.cert.signing_in')).not.toBeInTheDocument()
      release()
      await onScreen('code')
    } finally {
      holdAuth0 = undefined
    }
  })

  it('a return with no flow stored offers the sign-in again and calls nothing', async () => {
    server.process = certProcess()
    landOnCertReturn(`certCode=${CERT_CODE}&state=${CERT_STATE}`, null)
    renderCertPage()

    await onScreen('identify')
    expect(within(current()).getByRole('button', { name: 'csp.cert.start' })).toBeInTheDocument()
    expect(await bodiesTo('/processes/p1/auth/0')).toEqual([])
  })

  it('a stored flow from an earlier page load says the page did not load, once per login', async () => {
    server.process = certProcess()
    sessionStorage.setItem(
      certAuthStorageKey('p1'),
      JSON.stringify({
        state: 's'.repeat(22),
        codeVerifier: CERT_VERIFIER,
        startedAt: Date.now() - 30_000,
        loadId: 'earlier',
      })
    )
    const { unmount } = renderCertPage()
    await onScreen('identify')
    expect(await screen.findByText('csp.cert.not_loaded')).toBeInTheDocument()
    unmount()

    renderCertPage()
    await onScreen('identify')
    expect(screen.queryByText('csp.cert.not_loaded')).not.toBeInTheDocument()
  })

  it('server-renders the certificate identify screen with the start off until hydration', () => {
    server.process = certProcess()
    const html = renderToString(
      <AllProviders queryClient={queryClient} appEnv={{ CERT_GATEWAY_URL: 'https://cert.test:15140' }}>
        <VoterPage id='p1' election={server.process} brand={brand} />
      </AllProviders>
    )
    expect(html).toContain('data-screen="identify"')
    expect(html).not.toContain('nationalId')
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled/)
  })
})

describe('voter page membership check', () => {
  // Gate F9: a member the check lists no question for has nothing to vote, and is never told the session expired.
  it('a check that lists no question lands on notEligible and stays there', async () => {
    server.check = 'empty'
    renderPage()
    await onScreen('identify')
    fireEvent.change(within(current()).getByRole('textbox'), { target: { value: '42' } })
    fireEvent.click(within(current()).getByRole('checkbox', { hidden: true }))
    fireEvent.click(within(current()).getByRole('button', { name: 'voter.continue' }))
    await onScreen('notEligible')
    await act(() => vi.advanceTimersByTimeAsync(25_000))
    expect(current()).toHaveAttribute('data-screen', 'notEligible')
  })

  // Gate F11: the page, not only the reducer, signs out on a 401 from the check.
  it('a 401 from the check after identification goes back to identify with the session note', async () => {
    renderPage()
    await identify()
    server.check = 'unauthorized'
    act(() => {
      focusManager.setFocused(false)
      focusManager.setFocused(true)
    })
    await onScreen('identify')
    expect(within(current()).getByText('voter.identify.session_expired')).toBeInTheDocument()
  })
})

describe('a session that ends leaves no answer for the next voter', () => {
  const signOut = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'voter.sign_out' }))
    await onScreen('identify')
  }
  const lostSession = async () => {
    server.check = 'unauthorized'
    act(() => {
      focusManager.setFocused(false)
      focusManager.setFocused(true)
    })
    await onScreen('identify')
  }

  // Voter A's answer is in the flow and in the SDK form: neither may reach voter B.
  it.each([
    ['signs out', signOut],
    ['gets a 401 from the check', lostSession],
  ])('after voter A %s, voter B finds question 1 unanswered', async (_how, end) => {
    renderPage()
    await identify()
    await answerFirst()
    await end()
    server.check = 'ok'
    await identify('43')
    expect(within(current()).getByDisplayValue('1')).not.toBeChecked()
    // "Vote" is off for everyone until it arms.
    await act(() => vi.advanceTimersByTimeAsync(VOTER_CAST_ARM_MS))
    expect(screen.getByTestId('voter-cast')).toHaveAttribute('aria-disabled')
  })
})

describe('voter page shell', () => {
  it('shows the organisation logo and name in the top bar, and the logo is not a link (ruling R18)', async () => {
    const logo = 'https://cdn.example/acme.svg'
    renderPage(server.process, { branded: true, name: 'Acme', logo })
    await onScreen('identify')
    const header = document.querySelector('header') as HTMLElement
    expect(header.querySelector('img')).toHaveAttribute('src', logo)
    expect(header.querySelector('a')).toBeNull()
    expect(header).toHaveTextContent('Acme')
  })

  it('keeps the Vocdoni symbol beside the name when the vote shows no logo', async () => {
    renderPage()
    await onScreen('identify')
    const header = document.querySelector('header') as HTMLElement
    expect(header.querySelector('img')).toBeNull()
    expect(header.querySelector('svg')).not.toBeNull()
    expect(header.querySelector('a')).toBeNull()
    expect(header).toHaveTextContent('Ateneu')
  })

  it('puts the terms and privacy links in the credit line, at the foot and in the bar (ruling R18)', async () => {
    i18n.addResource(
      'en',
      'common',
      'footer.terms_and_privacy',
      '<link1>Terms of use</link1> & <link2>Privacy Policy</link2>'
    )
    const env = buildAppEnv({})
    renderPage()
    await onScreen('identify')
    const foot = document.querySelector('footer') as HTMLElement
    const bar = screen.getByRole('region', { name: 'voter.actions_label' })
    expect(foot).toHaveTextContent('voter.credit.text')
    for (const place of [foot, bar]) {
      const credit = within(place).getByText('voter.credit.text').parentElement as HTMLElement
      const terms = within(credit).getByRole('link', { name: 'Terms of use' })
      const privacy = within(credit).getByRole('link', { name: 'Privacy Policy' })
      expect(terms).toHaveAttribute('href', env.TERMS_OF_SERVICE_URL)
      expect(privacy).toHaveAttribute('href', env.PRIVACY_POLICY_URL)
      // A new tab, so reading them never ends the voter's session.
      for (const link of [terms, privacy]) {
        expect(link).toHaveAttribute('target', '_blank')
        expect(link.getAttribute('rel')).toContain('noopener')
      }
    }
    // Nothing of the footer is left at the end of the column.
    expect(within(screen.getByRole('main')).getAllByRole('link', { name: 'Terms of use' })).toHaveLength(1)
    expect(within(bar).getByRole('link', { name: 'Terms of use' })).toBeInTheDocument()
  })

  it('shows the legal notice on identification, in a new tab for its link, and not on a question', async () => {
    renderPage()
    await onScreen('identify')
    const notice = screen.getByTestId('layout-legal-notice')
    expect(screen.getByRole('main')).toContainElement(notice)
    expect(within(notice).getByRole('link', { name: 'vocdoni.io' })).toHaveAttribute('target', '_blank')
    await identify()
    expect(screen.queryByTestId('layout-legal-notice')).toBeNull()
  })
})

describe('voter legal notice placement', () => {
  it.each<[VoterScreenKind, boolean]>([
    ['identify', true],
    ['alreadyVoted', true],
    ['upcoming', true],
    ['closed', true],
    ['canceled', true],
    ['notEligible', true],
    ['unavailable', true],
    ['results', true],
    ['question', false],
    ['summary', false],
    ['roomSet', false],
    ['roomAll', false],
    ['sending', false],
    ['voted', false],
    ['code', false],
    ['checking', false],
  ])('%s: %s', (kind, shown) => {
    expect(showsLegalNotice(kind)).toBe(shown)
  })
})

describe('voter page with a device clock that runs ahead (gate F4)', () => {
  it("keeps the vote open until the server says it ended, not the device's clock", async () => {
    // The device is ten minutes ahead of the server, the vote ends in five by the server's clock.
    server.process = makeProcess({ endDate: new Date(NOW + 5 * 60_000).toISOString() })
    vi.setSystemTime(NOW + 10 * 60_000)
    render(
      <AllProviders queryClient={queryClient}>
        <VoterServerNow.Provider value={NOW}>
          <VoterPage id='p1' election={server.process} brand={brand} />
        </VoterServerNow.Provider>
      </AllProviders>
    )
    await onScreen('identify')
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(current()).toHaveAttribute('data-screen', 'identify')
    pushServer(makeProcess({ status: 'ENDED', endDate: new Date(NOW + 5 * 60_000).toISOString() }))
    await onScreen('closed')
  })
})

describe('voter page clock at hydration (conformance D-24)', () => {
  it("draws the server's screen at the server's instant, then follows the browser's clock", async () => {
    // The vote opens a minute after the server read it; the browser's clock is already past the start.
    server.process = makeProcess({ startDate: new Date(NOW + 60_000).toISOString() })
    const page = (
      <AllProviders queryClient={queryClient}>
        <VoterServerNow.Provider value={NOW}>
          <VoterPage id='p1' election={server.process} brand={brand} />
        </VoterServerNow.Provider>
      </AllProviders>
    )
    const html = renderToString(page)
    expect(html).toContain('data-screen="upcoming"')

    vi.setSystemTime(NOW + 120_000)
    const container = document.createElement('div')
    container.innerHTML = html
    document.body.appendChild(container)
    const failures: unknown[] = []
    let root: ReturnType<typeof hydrateRoot> | undefined
    await act(async () => {
      root = hydrateRoot(container, page, { onRecoverableError: (error) => failures.push(error) })
    })
    expect(failures).toEqual([])
    await waitFor(() =>
      expect(container.querySelector('[data-testid="voter-screen"]')).toHaveAttribute('data-screen', 'identify')
    )
    act(() => root?.unmount())
    container.remove()
  })
})

describe('voter results follow the vote with no reload (SP5)', () => {
  it('provisional figures change with a poll, then count and turn final when the vote ends', async () => {
    const endDate = new Date(NOW + 120_000).toISOString()
    server.process = tallied(makeProcess({ endDate }))
    renderPage()
    await onScreen('identify')
    fireEvent.click(screen.getByTestId('voter-show-results'))
    await onScreen('results')
    expect(heading()).toHaveTextContent('voter.results.provisional_title')
    expect(firstBar()).toHaveAttribute('aria-valuenow', '67')
    const focusedOnOpen = document.activeElement
    pushServer(tallied(makeProcess({ endDate }), { results: [['7', '2']] }))
    await waitFor(() => expect(firstBar()).toHaveAttribute('aria-valuenow', '78'))
    expect(document.querySelector('[data-leading]')).toBeNull()
    // The end instant passes: over by the clock, before the chain marks the tally final.
    await act(() => vi.advanceTimersByTimeAsync(121_000))
    await waitFor(() => expect(heading()).toHaveTextContent('voter.results.counting_title'))
    // A live change never moves the focus (it stays where opening the results put it).
    expect(document.activeElement).toBe(focusedOnOpen)
    expect(document.querySelector('[data-leading]')).toBeNull()
    pushServer(tallied(makeProcess({ status: 'RESULTS', endDate }), { results: [['7', '2']], final: true }))
    await waitFor(() => expect(heading()).toHaveTextContent('voter.results.final_title'))
    expect(current()).toHaveAttribute('data-screen', 'results')
    expect(document.querySelector('[data-leading]')).not.toBeNull()
  })

  it('a secret vote shows no figure until the chain publishes its tally, hidden again if it is extended', async () => {
    // Over by the clock; its secret tally is not published yet.
    server.process = tallied(makeProcess({ endDate: EARLIER }), { secret: true, results: [] })
    renderPage()
    await onScreen('closed')
    fireEvent.click(within(current()).getByRole('button', { name: 'voter.results.show' }))
    await onScreen('results')
    expect(heading()).toHaveTextContent('voter.results.counting_title')
    expect(screen.queryAllByRole('progressbar')).toHaveLength(0)
    // The organiser extends the vote: secret until it closes again.
    pushServer(tallied(makeProcess({ endDate: LATER }), { secret: true, results: [] }))
    await waitFor(() => expect(heading()).toHaveTextContent('Assemblea'))
    expect(within(current()).getByText('voter.results.hidden_help')).toBeInTheDocument()
    expect(screen.queryAllByRole('progressbar')).toHaveLength(0)
    // It closes and the chain publishes the tally.
    pushServer(tallied(makeProcess({ status: 'RESULTS', endDate: EARLIER }), { secret: true, final: true }))
    await waitFor(() => expect(heading()).toHaveTextContent('voter.results.final_title'))
    expect(screen.getAllByRole('progressbar')).toHaveLength(4)
    expect(document.querySelector('[data-leading]')).not.toBeNull()
  })
})
