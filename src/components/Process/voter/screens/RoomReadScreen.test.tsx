import { fireEvent, screen } from '@testing-library/react'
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
    facts: testFacts({ room, browsable: true, questionCount: 3 }),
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

  it('says when a question opens, and links to its ballot', () => {
    const flow = flowWith(testRoom([['closed', 'recorded'], 'open', 'toOpen']))
    renderWithFlow(<RoomReadScreen index={2} />, flow)
    expect(screen.getByRole('status')).toHaveTextContent('voter.room.open_title')
    fireEvent.click(screen.getByRole('button', { name: 'voter.room.vote_question' }))
    expect(flow.readQuestion).toHaveBeenCalledWith(1)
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
