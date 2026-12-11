import { fireEvent, screen, within } from '@testing-library/react'
import { renderWithFlow, testElection, testFacts, testFlow, testRoom } from '../test-flow'
import { initialVoterState, type RoomCast } from '../voter-flow'
import type { QuestionState } from '~utils/vote-state'
import { SummaryScreen } from './SummaryScreen'

const CODE = 'a3f1000000000000009c2e'
const election = testElection({
  initialStatus: 'PAUSED',
  questions: [1, 2, 3].map((n) => ({
    id: `q${n}`,
    title: { default: `Question ${n}` },
    description: { default: '' },
    choices: [
      { title: { default: `Yes ${n}` }, value: 0 },
      { title: { default: `No ${n}` }, value: 1 },
    ],
    type: 'singlechoice',
    status: 'ONGOING',
    metadata: { voterResults: 'shown' },
    results: { voteCount: 3, results: [['2', '1']] },
  })),
})

type Row = QuestionState | [QuestionState, RoomCast]
const summary = (rows: Row[], over: Parameters<typeof testFlow>[0] = {}) =>
  testFlow({
    screen: { kind: 'summary' },
    election,
    walk: rows.map((_, index) => index),
    facts: testFacts({ byQuestion: true, room: testRoom(rows), answered: rows.map(() => false) }),
    chain: rows.map((row) => (Array.isArray(row) && row[1] === 'recorded' ? 'recorded' : 'missing')),
    ...over,
  })
// Each question's block, named by its title (a result card is a region of its own).
const blocks = () => screen.getAllByRole('region', { name: /^Question \d$/ })
const disc = () => screen.getByTestId('voter-screen').querySelector('[data-part="success-disc"]')

describe('SummaryScreen', () => {
  it('lists every question of the walk with its number, state and title, and no option list', () => {
    renderWithFlow(<SummaryScreen />, summary(['open', ['open', 'recorded'], 'toOpen']))
    expect(screen.getByTestId('voter-screen')).toHaveAttribute('data-screen', 'summary')
    expect(screen.getByTestId('voter-screen')).toHaveClass('ph-no-capture')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('voter.walk.summary')
    expect(blocks().map((block) => within(block).getAllByRole('heading', { level: 2 })[0].textContent)).toEqual([
      'Question 1',
      'Question 2',
      'Question 3',
    ])
    expect(screen.getAllByText('voter.walk.question_number')).toHaveLength(3)
    expect(within(blocks()[0]).getByText('voter.room.state.open_skipped')).toBeInTheDocument()
    expect(within(blocks()[1]).getByText('voter.room.state.voted')).toBeInTheDocument()
    expect(within(blocks()[2]).getByText('voter.room.state.waiting')).toBeInTheDocument()
    expect(screen.queryByRole('radio')).toBeNull()
    expect(screen.queryByRole('checkbox')).toBeNull()
  })

  it('lists only the questions of the walk', () => {
    renderWithFlow(<SummaryScreen />, summary(['open', 'open', 'open'], { walk: [0, 2] }))
    expect(blocks().map((block) => within(block).getAllByRole('heading', { level: 2 })[0].textContent)).toEqual([
      'Question 1',
      'Question 3',
    ])
  })

  it('offers "Vote" on a votable question only, each named by its number, and goes to its screen', () => {
    const flow = summary(['open', ['open', 'recorded'], 'closed'])
    renderWithFlow(<SummaryScreen />, flow)
    const [first, second, third] = blocks()
    const vote = within(first).getByRole('button', { name: 'voter.room.vote_question' })
    expect(vote).toHaveTextContent('voter.walk.vote')
    fireEvent.click(vote)
    expect(flow.goTo).toHaveBeenCalledWith({ name: 'question', index: 0 })
    expect(within(second).queryByRole('button', { name: 'voter.room.vote_question' })).toBeNull()
    fireEvent.click(within(second).getByRole('button', { name: 'voter.walk.view_question_label' }))
    expect(flow.goTo).toHaveBeenCalledWith({ name: 'question', index: 1 })
    expect(within(third).getByRole('button', { name: 'voter.walk.view_question_label' })).toHaveTextContent(
      'voter.walk.view_question'
    )
    // The e2e handles of a block: which question it is, and whether its one button is "Vote".
    expect(first).toHaveAttribute('data-question-index', '0')
    expect(first).toHaveAttribute('data-votable', 'true')
    expect(second).toHaveAttribute('data-votable', 'false')
  })

  it('names the answer this session cast and shows the receipt of a recorded vote', () => {
    renderWithFlow(
      <SummaryScreen />,
      summary(['open', ['open', 'recorded']], {
        state: { ...initialVoterState, landed: { '1': '1' } },
        voteIds: { q2: CODE },
      })
    )
    const [first, second] = blocks()
    expect(within(second).getByText('voter.room.you_voted')).toBeInTheDocument()
    expect(within(second).getByRole('link')).toHaveAttribute('href', `https://explorer.vote/verify/${CODE}`)
    expect(within(first).queryByText('voter.room.you_voted')).toBeNull()
    expect(within(first).queryByRole('link')).toBeNull()
  })

  it('leads with what the receipts below are for, in a sentence of its own rather than the card note', () => {
    renderWithFlow(
      <SummaryScreen />,
      summary(['open', ['open', 'recorded']], {
        state: { ...initialVoterState, landed: { '1': '1' } },
        voteIds: { q2: CODE },
      })
    )
    expect(screen.getByText('voter.walk.summary_note')).toBeInTheDocument()
    expect(screen.queryByText('voter.receipt.card_note')).toBeNull()
  })

  it('has no lead about receipts while there is none to show', () => {
    renderWithFlow(<SummaryScreen />, summary(['open', 'open']))
    expect(screen.queryByText('voter.walk.summary_note')).toBeNull()
  })

  it('shows a result once the voter voted the question or it closed, never on a votable one', () => {
    renderWithFlow(<SummaryScreen />, summary(['open', ['open', 'recorded'], 'closed']))
    const [first, second, third] = blocks()
    expect(within(first).queryByRole('heading', { name: /voter\.room\.result/ })).toBeNull()
    expect(within(second).getByRole('heading', { name: 'voter.room.result_provisional' })).toBeInTheDocument()
    expect(within(third).getByRole('heading', { name: 'voter.room.result_title' })).toBeInTheDocument()
  })

  it('thanks the voter once nothing is left to vote after a cast of this session', () => {
    const done = { ...initialVoterState, castDone: true }
    const { unmount } = renderWithFlow(
      <SummaryScreen />,
      summary(
        [
          ['open', 'recorded'],
          ['closed', 'recorded'],
        ],
        { state: done }
      )
    )
    expect(disc()).not.toBeNull()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('voter.receipt.title')
    expect(screen.getByTestId('vote-receipt')).toHaveTextContent('voter.receipt.help')
    unmount()
    // A question that opened since: something is left to vote, so no thanks.
    renderWithFlow(<SummaryScreen />, summary([['open', 'recorded'], 'open'], { state: done }))
    expect(disc()).toBeNull()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('voter.walk.summary')
  })

  it('with nothing opened yet, every question reads "Not opened yet" and none offers a vote', () => {
    renderWithFlow(<SummaryScreen />, summary(['toOpen', 'toOpen']))
    expect(screen.getAllByText('voter.room.state.waiting')).toHaveLength(2)
    expect(screen.queryByRole('button', { name: 'voter.room.vote_question' })).toBeNull()
    expect(disc()).toBeNull()
  })

  it("a title opens its question, whatever the question's state", () => {
    const flow = summary(['open', 'closed', 'toOpen'])
    renderWithFlow(<SummaryScreen />, flow)
    blocks().forEach((block, index) => {
      const title = within(within(block).getAllByRole('heading', { level: 2 })[0]).getByRole('button')
      expect(title).toHaveTextContent(`Question ${index + 1}`)
      fireEvent.click(title)
      expect(flow.goTo).toHaveBeenLastCalledWith({ name: 'question', index })
    })
  })

  it('has no action bar, and offers no results', () => {
    renderWithFlow(<SummaryScreen />, summary(['open', 'open']))
    expect(screen.queryByRole('button', { name: /results/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'voter.room.read_prev' })).toBeNull()
    expect(screen.getByTestId('voter-screen').querySelector('[data-scope="action-bar"]')).toBeNull()
  })

  it('a vote paused as a whole carries the paused notice, and no question offers "Vote"', () => {
    renderWithFlow(
      <SummaryScreen />,
      summary(['paused', 'paused'], {
        facts: testFacts({ status: 'PAUSED', wholePause: true, room: testRoom(['paused', 'paused'], 'paused') }),
      })
    )
    expect(screen.getAllByRole('status')[0]).toHaveTextContent('voter.paused.notice_title')
    expect(screen.getAllByText('voter.room.state.paused')).toHaveLength(2)
    expect(screen.queryByRole('button', { name: 'voter.room.vote_question' })).toBeNull()
  })

  it('turns every action off while a cast runs', () => {
    renderWithFlow(<SummaryScreen />, summary(['open', 'closed'], { casting: true }))
    for (const button of screen.getAllByRole('button')) expect(button).toBeDisabled()
  })

  it('says once that a vote the chain does not hold was not recorded, with no success mark', () => {
    renderWithFlow(
      <SummaryScreen />,
      summary([['open', 'lost'], 'closed'], {
        state: { ...initialVoterState, castDone: true },
        statuses: ['unconfirmed', undefined],
      })
    )
    expect(disc()).toBeNull()
    expect(screen.getAllByText('vote.disabled.unconfirmed')).toHaveLength(1)
    expect(screen.getByText('voter.room.state.open_lost')).toBeInTheDocument()
  })

  // The SDK rebuilds its statuses from a fresh check at each cast, and a check that lags can read an earlier vote as
  // signed or unconfirmed: a question recorded on chain is not one the chain does not hold.
  it('reads no lost or signed vote from the status of a question recorded on chain', () => {
    renderWithFlow(
      <SummaryScreen />,
      summary(
        [
          ['open', 'recorded'],
          ['closed', 'recorded'],
        ],
        { state: { ...initialVoterState, castDone: true }, statuses: ['unconfirmed', 'signed'] }
      )
    )
    expect(disc()).not.toBeNull()
    expect(screen.queryByText('vote.disabled.unconfirmed')).toBeNull()
    expect(screen.queryByText('vote.disabled.signed')).toBeNull()
  })
})

describe('SummaryScreen, anonymous census', () => {
  const anonymous = (justCast: boolean) =>
    summary([['open', 'recorded'], 'open'], {
      anonymous: true,
      voteIds: { q1: CODE },
      state: { ...initialVoterState, justCast },
    })

  it('right after a cast, shows the codes in full with the warning, the copy and the download', () => {
    renderWithFlow(<SummaryScreen />, anonymous(true))
    expect(screen.getAllByText('voter.receipt.anonymous_warning')).toHaveLength(1)
    expect(screen.getByText('voter.receipt.card_note_anonymous')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'voter.receipt.copy' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'voter.receipt.download' })).toBeInTheDocument()
  })

  it('keeps the warning, the copy and the download for as long as a code is held', () => {
    renderWithFlow(<SummaryScreen />, anonymous(false))
    expect(screen.getAllByText('voter.receipt.anonymous_warning')).toHaveLength(1)
    expect(screen.queryByText('voter.receipt.card_note_anonymous')).toBeNull()
    expect(screen.getByRole('button', { name: 'voter.receipt.copy' })).toBeInTheDocument()
    // The code itself stays with its question.
    expect(within(blocks()[0]).getByRole('link')).toHaveAttribute('href', `https://explorer.vote/verify/${CODE}`)
  })
})
