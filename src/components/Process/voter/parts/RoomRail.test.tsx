import { fireEvent, screen, within } from '@testing-library/react'
import { renderWithFlow, testElection, testFacts, testFlow, testRoom } from '../test-flow'
import { RoomRail, RoomStepProgress } from './RoomRail'

const questions = (count: number) =>
  Array.from({ length: count }, (_x, index) => ({
    id: `q${index + 1}`,
    title: { default: `Question ${index + 1}` },
    description: { default: '' },
    choices: [{ title: { default: 'Yes' }, value: 0 }],
    type: 'singlechoice',
    status: 'PAUSED',
  }))

describe('RoomRail', () => {
  it('gives each question its state and note, and ends the walk with the summary', () => {
    renderWithFlow(
      <RoomRail />,
      testFlow({
        screen: { kind: 'question', index: 2, votable: true },
        walk: [0, 1, 2, 3],
        election: testElection({ initialStatus: 'PAUSED', questions: questions(4) }),
        facts: testFacts({ room: testRoom([['closed', 'recorded'], 'closed', 'open', 'toOpen']) }),
      })
    )
    const rows = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(rows.slice(0, 4).map((row) => row.textContent)).toEqual([
      'Question 1voter.room.state.closed',
      '2Question 2voter.room.state.closed_missed',
      '3Question 3voter.room.state.open',
      '4Question 4voter.room.state.waiting',
    ])
    expect(rows[4]).toHaveTextContent('voter.walk.summary')
  })

  it('draws no tick for a vote the chain does not hold, open or closed', () => {
    renderWithFlow(
      <RoomRail />,
      testFlow({
        screen: { kind: 'question', index: 2, votable: false },
        walk: [0, 1, 2],
        election: testElection({ initialStatus: 'PAUSED', questions: questions(3) }),
        facts: testFacts({
          room: testRoom([
            ['closed', 'lost'],
            ['closed', 'unknown'],
            ['open', 'lost'],
          ]),
        }),
      })
    )
    const rows = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(rows.slice(0, 3).map((row) => row.textContent)).toEqual([
      '1Question 1voter.room.state.closed_lost',
      '2Question 2voter.room.state.closed_unknown',
      '3Question 3voter.room.state.open_lost',
    ])
  })

  it('links every other question of the walk and the summary, and marks the question on screen as current', () => {
    const flow = testFlow({
      screen: { kind: 'question', index: 0, votable: false },
      walk: [0, 1, 2],
      election: testElection({ initialStatus: 'PAUSED', questions: questions(3) }),
      facts: testFacts({ room: testRoom([['closed', 'recorded'], 'open', 'toOpen']) }),
    })
    renderWithFlow(<RoomRail />, flow)
    // The question on screen is no link: a move to it would clear its cast's error and push a duplicate step.
    expect(screen.queryByRole('button', { name: /Question 1/ })).toBeNull()
    const current = screen.getByText('Question 1').closest('[aria-current]')
    expect(current).toHaveAttribute('aria-current', 'step')
    fireEvent.click(current as Element)
    expect(flow.goTo).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /Question 2/ })).not.toHaveAttribute('aria-current')
    fireEvent.click(screen.getByRole('button', { name: /Question 3/ }))
    expect(flow.goTo).toHaveBeenCalledWith({ name: 'question', index: 2 })
    fireEvent.click(screen.getByRole('button', { name: /voter.walk.summary/ }))
    expect(flow.goTo).toHaveBeenCalledWith({ name: 'summary' })
  })

  it('a together vote lists its questions as text, not links, with no summary row', () => {
    renderWithFlow(
      <RoomRail />,
      testFlow({
        screen: { kind: 'roomAll' },
        walk: [],
        facts: testFacts({ openSetTogether: true, room: testRoom([['closed', 'recorded'], 'open', 'open']) }),
        election: testElection({ questions: questions(3) }),
      })
    )
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.queryByText('voter.walk.summary')).toBeNull()
  })

  it('folds a long agenda and unfolds each group', () => {
    const room = testRoom(
      Array.from({ length: 20 }, (_x, index) =>
        index < 12 ? (['closed', 'recorded'] as const) : index === 12 ? 'open' : 'toOpen'
      ) as Parameters<typeof testRoom>[0]
    )
    renderWithFlow(
      <RoomRail />,
      testFlow({
        screen: { kind: 'roomAll' },
        walk: [],
        election: testElection({ initialStatus: 'PAUSED', questions: questions(20) }),
        facts: testFacts({ room, openSetTogether: true }),
      })
    )
    expect(within(screen.getByRole('list')).getAllByRole('listitem')).toHaveLength(6)
    expect(screen.getByText('voter.room.fold_closed')).toBeInTheDocument()
    expect(screen.getByText('+4')).toBeInTheDocument()
    const [closedToggle, moreToggle] = screen.getAllByRole('button', { name: 'voter.room.show_them' })
    fireEvent.click(moreToggle)
    expect(within(screen.getByRole('list')).getAllByRole('listitem')).toHaveLength(9)
    fireEvent.click(closedToggle)
    expect(within(screen.getByRole('list')).getAllByRole('listitem')).toHaveLength(20)
  })
})

describe('RoomStepProgress', () => {
  it('on the walk: the place among the voter questions, and "Summary" to jump there', () => {
    const flow = testFlow({
      screen: { kind: 'question', index: 1, votable: true },
      walk: [0, 1, 2],
      election: testElection({ initialStatus: 'PAUSED', questions: questions(3) }),
      facts: testFacts({ room: testRoom([['closed', 'recorded'], 'open', 'toOpen']) }),
    })
    renderWithFlow(<RoomStepProgress />, flow)
    expect(screen.getByText('voter.progress.question')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'voter.walk.summary' }))
    expect(flow.goTo).toHaveBeenCalledWith({ name: 'summary' })
  })

  it('"Summary" waits while a cast runs', () => {
    renderWithFlow(
      <RoomStepProgress />,
      testFlow({
        screen: { kind: 'question', index: 1, votable: true },
        casting: true,
        election: testElection({ initialStatus: 'PAUSED', questions: questions(3) }),
        facts: testFacts({ room: testRoom([['closed', 'recorded'], 'open', 'toOpen']) }),
      })
    )
    expect(screen.getByRole('button', { name: 'voter.walk.summary' })).toBeDisabled()
  })

  it('a together vote says where the set is', () => {
    renderWithFlow(
      <RoomStepProgress />,
      testFlow({
        screen: { kind: 'roomSet', set: [1, 2] },
        walk: [],
        election: testElection({ questions: questions(3) }),
        facts: testFacts({ openSetTogether: true, room: testRoom([['closed', 'recorded'], 'open', 'open']) }),
      })
    )
    expect(screen.getByText('voter.progress.room_open')).toBeInTheDocument()
  })
})
