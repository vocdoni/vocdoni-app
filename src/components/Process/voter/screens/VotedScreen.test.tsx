import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { createTestI18n } from '~src/test-utils'
import { renderWithFlow, testElection, testFacts, testFlow, testRoom } from '../test-flow'
import { initialVoterState } from '../voter-flow'
import { VotedScreen } from './VotedScreen'

const CODES = { q1: 'a3f1000000000000009c2e', q2: '77b000000000000041da' }
const castDone = { ...initialVoterState, castDone: true }
// Both questions open and on chain: what the voted view reads after a classic cast.
const voted = (over: Parameters<typeof testFlow>[0] = {}) =>
  testFlow({
    screen: { kind: 'voted' },
    facts: testFacts({
      room: testRoom([
        ['open', 'recorded'],
        ['open', 'recorded'],
      ]),
    }),
    chain: ['recorded', 'recorded'],
    statuses: ['confirmed', 'confirmed'],
    voteIds: CODES,
    ...over,
  })
const disc = () => screen.getByTestId('voter-screen').querySelector('[data-part="success-disc"]')

describe('the voted view (spec D2)', () => {
  it('thanks the voter for the cast this session just landed, and lists each question with its code', () => {
    renderWithFlow(<VotedScreen />, voted({ state: castDone }))
    expect(screen.getByTestId('voter-screen')).toHaveAttribute('data-screen', 'voted')
    expect(screen.getByTestId('voter-screen')).toHaveClass('ph-no-capture')
    expect(disc()).not.toBeNull()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('voter.receipt.title')
    expect(screen.getByTestId('vote-receipt')).toHaveTextContent('voter.receipt.help')
    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual([
      'Question 1',
      'Question 2',
    ])
    expect(screen.getAllByText('voter.room.state.voted')).toHaveLength(2)
    // Each code, in the testid's subtree the e2e helper reads, linked to the Explorer of the vote's own chain.
    const links = within(screen.getByTestId('vote-receipt')).getAllByRole('link')
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      'https://explorer.vote/verify/a3f1000000000000009c2e',
      'https://explorer.vote/verify/77b000000000000041da',
    ])
  })

  it('says the voter already voted when no cast of this session brought them here', () => {
    renderWithFlow(<VotedScreen />, voted())
    expect(disc()).not.toBeNull()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('voter.voted.title')
    expect(screen.queryByText(/voter\.receipt\.help/)).not.toBeInTheDocument()
  })

  // Gate F4: with no room (a cast that dropped an answer for good, a classic vote paused as a whole), a question the
  // voter did not cast would read "Open now".
  it.each([
    { status: undefined, listed: ['Question 1'] },
    { status: 'ineligible', listed: ['Question 1'] },
    { status: 'unconfirmed', listed: ['Question 1', 'Question 2'] },
  ])('with no room, lists only the questions the voter cast (q2 $status)', ({ status, listed }) => {
    renderWithFlow(
      <VotedScreen />,
      voted({
        facts: testFacts(),
        chain: ['recorded', 'missing'],
        statuses: ['confirmed', status],
        voteIds: { q1: CODES.q1 },
      })
    )
    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual(listed)
    expect(screen.queryByText('voter.room.state.open')).not.toBeInTheDocument()
  })

  it('the summary of the walk: no results link, "Previous" back to the last question of the walk', () => {
    const flow = voted({
      screen: { kind: 'summary' },
      walk: [0, 1],
      facts: testFacts({ room: testRoom(['open', 'open']) }),
    })
    renderWithFlow(<VotedScreen summary />, flow)
    expect(screen.getByTestId('voter-screen')).toHaveAttribute('data-screen', 'summary')
    expect(screen.queryByRole('button', { name: /results/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'voter.room.read_prev' }))
    expect(flow.goTo).toHaveBeenCalledWith({ name: 'question', index: 1 })
  })

  it('the summary of a vote paused as a whole carries the paused notice', () => {
    renderWithFlow(
      <VotedScreen summary />,
      voted({
        screen: { kind: 'summary' },
        facts: testFacts({ status: 'PAUSED', wholePause: true, room: testRoom(['paused', 'paused'], 'paused') }),
      })
    )
    expect(screen.getByRole('status')).toHaveTextContent('voter.paused.notice_title')
  })

  it('counts only the answers the chain holds, and says once why another one is missing (gate F3)', async () => {
    const i18nInstance = await createTestI18n({
      resources: {
        en: { common: { voter: { receipt: { help_one: '{{count}} answer', help_other: '{{count}} answers' } } } },
      },
      useReactI18next: true,
    })
    renderWithFlow(
      <VotedScreen />,
      voted({
        state: castDone,
        chain: ['recorded', 'missing'],
        statuses: ['confirmed', 'signed'],
        voteIds: { q1: CODES.q1 },
        facts: testFacts({
          room: testRoom([
            ['open', 'recorded'],
            ['open', 'authorised'],
          ]),
        }),
      }),
      { i18nInstance }
    )
    expect(screen.getByText('1 answer')).toBeInTheDocument()
    expect(screen.getAllByText('vote.disabled.signed')).toHaveLength(2)
    expect(screen.getAllByRole('link')).toHaveLength(1)
  })

  it('drops the success mark when a vote the chain does not hold is among them', () => {
    renderWithFlow(
      <VotedScreen />,
      voted({
        state: castDone,
        chain: ['recorded', 'missing'],
        statuses: ['confirmed', 'unconfirmed'],
        voteIds: { q1: CODES.q1 },
        facts: testFacts({
          room: testRoom([
            ['open', 'recorded'],
            ['open', 'lost'],
          ]),
        }),
      })
    )
    expect(disc()).toBeNull()
    expect(screen.queryByText(/voter\.receipt\.help/)).not.toBeInTheDocument()
    expect(screen.getByText('vote.disabled.unconfirmed')).toBeInTheDocument()
    expect(screen.getByText('voter.room.state.open_lost')).toBeInTheDocument()
  })

  it('offers the results in the action bar, also for a vote secret until the end', () => {
    const flow = voted({ facts: testFacts({ secretUntilTheEnd: true, room: testRoom(['open', 'open']) }) })
    renderWithFlow(<VotedScreen />, flow)
    const bar = screen.getByRole('region', { name: 'voter.actions_label' })
    expect(within(bar).getAllByRole('button')).toHaveLength(1)
    fireEvent.click(within(bar).getByRole('button', { name: 'voter.results.show' }))
    expect(flow.showResults).toHaveBeenCalledWith(true)
  })

  it('leaves the codes unlinked on a chain with no Explorer', () => {
    renderWithFlow(<VotedScreen />, voted({ election: testElection({ chainId: 'vocdoni/TEST/1' }) }))
    expect(screen.getByText('a3f1…9c2e')).toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('says once what a receipt code is for, when the voter holds one', () => {
    const { unmount } = renderWithFlow(<VotedScreen />, voted())
    expect(screen.getAllByText('voter.receipt.card_note')).toHaveLength(1)
    unmount()
    renderWithFlow(<VotedScreen />, voted({ voteIds: {} }))
    expect(screen.queryByText('voter.receipt.card_note')).not.toBeInTheDocument()
  })

  it('leaves a plain census without the warning, the copy or the download', () => {
    renderWithFlow(<VotedScreen />, voted({ state: castDone }))
    expect(screen.queryByText('voter.receipt.anonymous_warning')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'voter.receipt.copy' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'voter.receipt.download' })).toBeNull()
  })

  it('an anonymous vote authorised elsewhere links to the page where its code is checked', () => {
    const flow = voted({
      anonymous: true,
      chain: ['missing', 'missing'],
      statuses: ['signed', 'signed'],
      voteIds: {},
      facts: testFacts({
        room: testRoom([
          ['open', 'authorised'],
          ['open', 'authorised'],
        ]),
      }),
    })
    renderWithFlow(<VotedScreen />, flow)
    // A vote this device cannot show is not claimed as voted (board V4VoterWideMore 13).
    expect(disc()).toBeNull()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('voter.voted.anonymous_title')
    fireEvent.click(screen.getByTestId('voter-verify-receipt'))
    expect(flow.verifyReceipt).toHaveBeenCalledWith(true)
  })

  it('heads a vote the chain does not hold with the vote\'s title, not "You have already voted" (gate F3)', () => {
    const flow = voted({
      chain: ['recorded', 'missing'],
      statuses: ['confirmed', 'unconfirmed'],
      voteIds: { q1: CODES.q1 },
      facts: testFacts({
        room: testRoom([
          ['open', 'recorded'],
          ['open', 'lost'],
        ]),
      }),
    })
    renderWithFlow(<VotedScreen />, flow)
    const title = (flow.election.title as { default: string }).default
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(title)
    expect(screen.getByRole('heading', { level: 1 })).not.toHaveTextContent('voter.voted.title')
  })
})

describe('the voted view of an anonymous census (board 12)', () => {
  const anonymous = () => renderWithFlow(<VotedScreen />, voted({ anonymous: true, state: castDone }))

  it('warns to keep the codes now, once, under the head', () => {
    anonymous()
    expect(screen.getAllByText('voter.receipt.anonymous_warning')).toHaveLength(1)
    expect(screen.getByTestId('vote-receipt')).toHaveTextContent('voter.receipt.help_anonymous')
  })

  it('copies every code with a brief confirmation announced politely', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    anonymous()
    fireEvent.click(screen.getByRole('button', { name: 'voter.receipt.copy' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'voter.receipt.copied' })).toBeInTheDocument())
    expect(writeText).toHaveBeenCalledWith('Question 1: a3f1000000000000009c2e\nQuestion 2: 77b000000000000041da')
  })

  it('says so when the codes cannot be copied, and offers the download instead', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'))
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    anonymous()
    fireEvent.click(screen.getByRole('button', { name: 'voter.receipt.copy' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'voter.receipt.copy_failed' })).toBeInTheDocument())
  })

  it('downloads every code with its question and where to verify it', async () => {
    const createObjectURL = vi.fn(() => 'blob:receipt')
    Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true })
    Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    anonymous()
    fireEvent.click(screen.getByRole('button', { name: 'voter.receipt.download' }))
    const blob = (createObjectURL.mock.calls[0] as unknown as [Blob])[0]
    const text = await new Promise<string>((resolve) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.readAsText(blob)
    })
    expect(text).toMatch(/^Assemblea General\n\nQuestion 1\na3f1000000000000009c2e\n.*\n\nQuestion 2\n77b0/)
    click.mockRestore()
  })

  it('says a code the tab no longer holds cannot come back', () => {
    renderWithFlow(<VotedScreen />, voted({ anonymous: true, voteIds: { q1: CODES.q1 } }))
    expect(screen.getByText('aside.anonymous_receipt_gone')).toBeInTheDocument()
  })
})
