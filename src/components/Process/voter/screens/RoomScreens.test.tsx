import { fireEvent, screen } from '@testing-library/react'
import { renderWithFlow, testElection, testFacts, testFlow, testRoom } from '../test-flow'
import type { RoomFacts, VoterScreen } from '../voter-flow'
import { RoomOpenScreen, RoomSkippedScreen } from './RoomScreens'

// Three questions of a together vote.
const election = testElection({
  initialStatus: 'PAUSED',
  description: { default: 'The autumn assembly.' },
  questions: [1, 2, 3].map((n) => ({
    id: `q${n}`,
    title: { default: `Question ${n}` },
    description: { default: '' },
    choices: [
      { title: { default: `Yes ${n}` }, value: 0 },
      { title: { default: `No ${n}` }, value: 1 },
    ],
    type: 'singlechoice',
    status: 'PAUSED',
  })),
})
const flowIn = (screenValue: VoterScreen, room: RoomFacts, over: Parameters<typeof testFlow>[0] = {}) =>
  testFlow({ screen: screenValue, election, facts: testFacts({ room }), ...over })

describe('a together set left with "Back"', () => {
  it('speaks of the questions together and lists each one', () => {
    const flow = flowIn({ kind: 'roomOpen', index: 1 }, testRoom([['closed', 'recorded'], 'open', 'open']), {
      form: [1, 2],
    })
    renderWithFlow(<RoomOpenScreen index={1} />, flow)
    expect(screen.getByText('voter.room.kicker_set')).toBeInTheDocument()
    expect(screen.queryByText('voter.room.kicker')).toBeNull()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('voter.room.open_title_set')
    expect(screen.getAllByText('voter.room.open_label')).toHaveLength(2)
    expect(screen.getByText('Question 2')).toBeInTheDocument()
    expect(screen.getByText('Question 3')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'voter.room.vote_now' }))
    expect(flow.resume).toHaveBeenCalledWith(1)
  })
})

describe('a together set skipped', () => {
  it('speaks of the questions together and offers to vote them', () => {
    const flow = flowIn({ kind: 'roomSkipped', index: 1 }, testRoom([['closed', 'recorded'], 'open', 'open']), {
      form: [1, 2],
    })
    renderWithFlow(<RoomSkippedScreen index={1} />, flow)
    expect(screen.getByText('voter.room.open_label_set')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('voter.room.skipped_title_set')
    expect(screen.getByText('voter.room.skipped_help_set')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'voter.room.vote_question_set' }))
    expect(flow.resume).toHaveBeenCalledWith(1)
  })
})
