import { fireEvent, screen, within } from '@testing-library/react'
import { renderWithFlow, testElection, testFacts, testFlow, testRoom } from '../test-flow'
import { initialVoterState } from '../voter-flow'
import { RoomBrowse } from '../parts/RoomBrowse'
import { RoomReadScreen } from './RoomReadScreen'

const threeQuestions = testElection({
  initialStatus: 'PAUSED',
  questions: [1, 2, 3].map((n) => ({
    id: `q${n}`,
    title: { default: `Question ${n}` },
    description: { default: `About ${n}` },
    choices: [
      { title: { default: `Yes ${n}` }, value: 0 },
      { title: { default: `No ${n}` }, value: 1 },
    ],
    type: 'singlechoice',
    status: 'ONGOING',
  })),
})
const flowWith = (room: ReturnType<typeof testRoom>, over: Parameters<typeof testFlow>[0] = {}) =>
  testFlow({
    screen: { kind: 'roomRead', index: 2 },
    election: threeQuestions,
    facts: testFacts({ room, browsable: true, showAll: true, questionCount: 3 }),
    ...over,
  })

describe('one question read-only (roomRead)', () => {
  it('shows its state, title, description and options, disabled', () => {
    renderWithFlow(<RoomReadScreen index={2} />, flowWith(testRoom([['closed', 'recorded'], 'toOpen', 'toOpen'])))
    expect(screen.getByTestId('voter-screen')).toHaveAttribute('data-screen', 'roomRead')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Question 3')
    expect(screen.getByText('voter.room.state.waiting')).toBeInTheDocument()
    expect(screen.getByText('About 3')).toBeInTheDocument()
    expect(screen.getAllByRole('radio')).toHaveLength(2)
    for (const option of screen.getAllByRole('radio')) expect(option).toBeDisabled()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  // Spec D7 a: the sentence stays in the notice; the way to the ballot is the action bar's button.
  it('says when a question opens, and the action bar goes to its ballot', () => {
    const flow = flowWith(testRoom([['closed', 'recorded'], 'open', 'toOpen']))
    renderWithFlow(<RoomReadScreen index={2} />, flow)
    expect(screen.getByRole('status')).toHaveTextContent('voter.room.open_title')
    expect(within(screen.getByRole('status')).queryByRole('button')).toBeNull()
    const bar = screen.getByRole('region', { name: 'voter.actions_label' })
    fireEvent.click(within(bar).getByRole('button', { name: 'voter.room.vote_question' }))
    expect(flow.readQuestion).toHaveBeenCalledWith(1)
  })

  it('names the open questions when several are open, and offers no button when none is', () => {
    const flow = flowWith(testRoom([['closed', 'recorded'], 'open', 'open']))
    const { unmount } = renderWithFlow(<RoomReadScreen index={0} />, flow)
    fireEvent.click(screen.getByRole('button', { name: 'voter.room.vote_open_questions' }))
    expect(flow.readQuestion).toHaveBeenCalledWith(1)
    unmount()
    renderWithFlow(<RoomReadScreen index={0} />, flowWith(testRoom([['closed', 'recorded'], 'toOpen', 'toOpen'])))
    expect(screen.queryByRole('region', { name: 'voter.actions_label' })).toBeNull()
  })

  it('ticks the answer this session landed for a voted question, and none it only sent', () => {
    const voted = testRoom([['closed', 'recorded'], 'toOpen', 'toOpen'])
    const { unmount } = renderWithFlow(
      <RoomReadScreen index={0} />,
      flowWith(voted, { screen: { kind: 'roomRead', index: 0 }, state: { ...initialVoterState, landed: { '0': '1' } } })
    )
    expect(screen.getByRole('radio', { name: /No 1/ })).toBeChecked()
    expect(screen.getByRole('radio', { name: /Yes 1/ })).not.toBeChecked()
    unmount()
    renderWithFlow(
      <RoomReadScreen index={0} />,
      flowWith(voted, { screen: { kind: 'roomRead', index: 0 }, state: { ...initialVoterState, sent: { '0': '1' } } })
    )
    expect(screen.queryByRole('radio', { checked: true })).not.toBeInTheDocument()
    expect(screen.queryByText('voter.room.you_voted')).not.toBeInTheDocument()
  })

  it('ticks nothing for a voted question whose answer the SDK dropped, even with a landed entry (R18)', () => {
    renderWithFlow(
      <RoomReadScreen index={0} />,
      flowWith(testRoom([['closed', 'recorded'], 'toOpen', 'toOpen']), {
        screen: { kind: 'roomRead', index: 0 },
        state: { ...initialVoterState, landed: { '0': '1' }, dropped: [{ questionId: 'q1', reason: 'closed' }] },
      })
    )
    expect(screen.queryByRole('radio', { checked: true })).not.toBeInTheDocument()
  })
})

describe('a voted question: its vote and its receipt (spec D1, D6)', () => {
  const code = 'a'.repeat(64)
  const voted = testRoom([['closed', 'recorded'], 'toOpen', 'toOpen'])
  const at = (over: Parameters<typeof testFlow>[0] = {}) =>
    flowWith(voted, { screen: { kind: 'roomRead', index: 0 }, chain: ['recorded', 'missing', 'missing'], ...over })

  it('tags it voted and links its code to where it is verified', () => {
    renderWithFlow(<RoomReadScreen index={0} />, at({ voteIds: { q1: code } }))
    expect(screen.getByText('voter.room.state.voted')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'aaaa…aaaa' })).toHaveAttribute('href', expect.stringContaining(code))
  })

  it('shows no code when none is held, and says why for an anonymous vote', () => {
    const { unmount } = renderWithFlow(<RoomReadScreen index={0} />, at())
    expect(screen.getByText('voter.room.state.voted')).toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(screen.queryByText('aside.anonymous_receipt_gone')).not.toBeInTheDocument()
    unmount()
    renderWithFlow(<RoomReadScreen index={0} />, at({ anonymous: true }))
    expect(screen.getByText('aside.anonymous_receipt_gone')).toBeInTheDocument()
  })

  it.each([
    ['lost', 'voter.room.state.closed_lost'],
    ['unknown', 'voter.room.state.closed_unknown'],
    ['late', 'voter.room.state.closed_late'],
  ] as const)('a %s vote keeps its sentence: no tick, no code', (cast, sentence) => {
    const room = testRoom([['closed', cast], 'toOpen', 'toOpen'])
    renderWithFlow(
      <RoomReadScreen index={0} />,
      flowWith(room, {
        screen: { kind: 'roomRead', index: 0 },
        chain: ['unknown', 'missing', 'missing'],
        voteIds: {},
        state: { ...initialVoterState, landed: { '0': '1' } },
      })
    )
    expect(screen.getByText(sentence)).toBeInTheDocument()
    expect(screen.queryByText('voter.room.state.voted')).not.toBeInTheDocument()
    expect(screen.queryByRole('radio', { checked: true })).not.toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('an anonymous vote authorised elsewhere says so in the SDK words, with no code', () => {
    const room = testRoom([['closed', 'authorised'], 'toOpen', 'toOpen'])
    renderWithFlow(
      <RoomReadScreen index={0} />,
      flowWith(room, { screen: { kind: 'roomRead', index: 0 }, chain: ['unknown', 'missing', 'missing'] })
    )
    expect(screen.getByText('vote.disabled.signed')).toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('mutes the title of a question neither open nor voted, and not a voted one', () => {
    const { unmount } = renderWithFlow(<RoomReadScreen index={2} />, at({ screen: { kind: 'roomRead', index: 2 } }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveStyle({ color: 'var(--chakra-colors-fg-muted)' })
    unmount()
    renderWithFlow(<RoomReadScreen index={0} />, at())
    expect(screen.getByRole('heading', { level: 1 })).not.toHaveStyle({ color: 'var(--chakra-colors-fg-muted)' })
  })
})

describe('previous and next question (RoomBrowse)', () => {
  it('moves over the questions this voter may vote', () => {
    const room = testRoom(['closed', 'toOpen', 'toOpen', 'toOpen'])
    room.questions[2] = { ...room.questions[2], eligible: false }
    const flow = flowWith(room, { screen: { kind: 'roomRead', index: 1 } })
    renderWithFlow(<RoomBrowse />, flow)
    fireEvent.click(screen.getByRole('button', { name: 'voter.room.read_prev' }))
    expect(flow.readQuestion).toHaveBeenLastCalledWith(0)
    fireEvent.click(screen.getByRole('button', { name: 'voter.room.read_next' }))
    expect(flow.readQuestion).toHaveBeenLastCalledWith(3)
  })

  it('offers no previous on the first question and nothing on a vote that does not show every question', () => {
    const room = testRoom(['open', 'toOpen'])
    const { unmount } = renderWithFlow(<RoomBrowse />, flowWith(room, { screen: { kind: 'roomRead', index: 0 } }))
    expect(screen.queryByRole('button', { name: 'voter.room.read_prev' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'voter.room.read_next' })).toBeInTheDocument()
    unmount()
    renderWithFlow(<RoomBrowse />, testFlow({ facts: testFacts({ room }), screen: { kind: 'roomRead', index: 0 } }))
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})
