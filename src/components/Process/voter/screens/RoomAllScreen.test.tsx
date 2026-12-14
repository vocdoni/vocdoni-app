import { fireEvent, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { render } from '~src/test-utils'
import { VoterFlowContext, type VoterFlow } from '../flow-context'
import { renderWithFlow, testElection, testFacts, testFlow, testRoom } from '../test-flow'
import { initialVoterState } from '../voter-flow'
import { RoomAllScreen } from './RoomAllScreen'

vi.mock('../parts/QuestionBody', () => ({
  QuestionBody: ({ index, kicker, helpId }: { index: number; kicker?: ReactNode; helpId?: string }) => (
    <div>
      {kicker}
      <h2>Question {index + 1}</h2>
      <div id={helpId}>voter.question.help_single</div>
    </div>
  ),
}))

const fourQuestions = testElection({
  questions: [1, 2, 3, 4].map((n) => ({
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

const room = (over: Partial<ReturnType<typeof testRoom>> = {}) => {
  const base = testRoom([['closed', 'recorded'], 'open', 'open', 'toOpen'])
  return { ...base, ...over }
}
const flowWith = (over: Parameters<typeof testFlow>[0] = {}) =>
  testFlow({
    screen: { kind: 'roomAll' },
    election: fourQuestions,
    facts: testFacts({ room: room(), answered: [true, true, true, false] }),
    state: { ...initialVoterState, answers: { '1': '0', '2': '1' }, landed: { '0': '1' } },
    ...over,
  })

describe('every question on one screen (roomAll)', () => {
  it('lists every question in order: the open ones to answer, the rest read-only with their state', () => {
    renderWithFlow(<RoomAllScreen />, flowWith())
    expect(screen.getByTestId('voter-screen')).toHaveAttribute('data-screen', 'roomAll')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('voter.room.open_title_set')
    expect(screen.getByText('voter.room.kicker_set')).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual([
      'Question 1',
      'Question 2',
      'Question 3',
      'Question 4',
    ])
    expect(screen.getAllByText('voter.room.open_label')).toHaveLength(2)
    expect(screen.getByText('voter.room.state.voted')).toBeInTheDocument()
    expect(screen.getByText('voter.room.state.waiting')).toBeInTheDocument()
    expect(screen.getByText('About 4')).toBeInTheDocument()
    for (const option of screen.getAllByRole('radio')) expect(option).toBeDisabled()
    // No way back and no way to leave the questions unvoted: the cast alone.
    expect(screen.queryByRole('button', { name: 'voter.back' })).not.toBeInTheDocument()
    expect(document.querySelector('[data-scope="action-bar"] [data-part="secondary"]')).toBeNull()
  })

  // R2-AC5, F: with s off, the question not open and not cast is on no screen.
  it('lists every question the voter may vote, open or not', () => {
    renderWithFlow(
      <RoomAllScreen />,
      flowWith({ facts: testFacts({ room: room(), answered: [true, true, true, false] }) })
    )
    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual([
      'Question 1',
      'Question 2',
      'Question 3',
      'Question 4',
    ])
  })

  it('says which questions are open in a polite live region', () => {
    renderWithFlow(<RoomAllScreen />, flowWith())
    expect(document.querySelector('[aria-live="polite"]')).toHaveTextContent('voter.room.open_now')
  })

  it('leaves out the questions this voter may not vote', () => {
    const ineligible = room()
    ineligible.questions[3] = { ...ineligible.questions[3], eligible: false }
    renderWithFlow(<RoomAllScreen />, flowWith({ facts: testFacts({ room: ineligible }) }))
    expect(screen.queryByRole('heading', { name: 'Question 4' })).not.toBeInTheDocument()
  })

  it('ticks the answer this session landed for a voted question, and none once the session forgot it', () => {
    const { unmount } = renderWithFlow(<RoomAllScreen />, flowWith())
    expect(screen.getByRole('radio', { name: /No 1/ })).toBeChecked()
    expect(screen.getByRole('radio', { name: /Yes 1/ })).not.toBeChecked()
    expect(screen.queryByText('voter.room.you_voted')).not.toBeInTheDocument()
    unmount()
    renderWithFlow(<RoomAllScreen />, flowWith({ state: { ...initialVoterState, answers: { '1': '0', '2': '1' } } }))
    expect(screen.queryByRole('radio', { checked: true })).not.toBeInTheDocument()
  })

  it('names no answer for a question found voted elsewhere, and says so', () => {
    // The cast sent '1' for question 1, but the chain already held another device's vote.
    const state = { ...initialVoterState, sent: { '0': '1' }, votedElsewhere: ['q1'] }
    renderWithFlow(<RoomAllScreen />, flowWith({ state }))
    expect(screen.queryByRole('radio', { checked: true })).not.toBeInTheDocument()
    expect(screen.queryByText('voter.room.you_voted')).not.toBeInTheDocument()
    expect(screen.getByText('voter.room.voted_elsewhere')).toBeInTheDocument()
  })

  it('names no answer for a question whose cast did not land', () => {
    const lost = testRoom([['closed', 'lost'], 'open', 'open', 'toOpen'])
    renderWithFlow(<RoomAllScreen />, flowWith({ facts: testFacts({ room: lost }) }))
    expect(screen.queryByRole('radio', { checked: true })).not.toBeInTheDocument()
    expect(screen.queryByText('voter.room.you_voted')).not.toBeInTheDocument()
  })

  it('a read-only multiple choice question ticks every option it landed, as checkboxes', () => {
    const multi = testElection({
      questions: fourQuestions.questions.map((question, index) =>
        index === 0
          ? {
              ...question,
              type: 'multichoice',
              choices: [...question.choices, { title: { default: 'Maybe 1' }, value: 2 }],
            }
          : question
      ),
    })
    const state = { ...initialVoterState, answers: { '1': '0', '2': '1' }, landed: { '0': ['0', '2'] } }
    renderWithFlow(<RoomAllScreen />, flowWith({ election: multi, state }))
    expect(screen.getByRole('checkbox', { name: /Yes 1/ })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /No 1/ })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: /Maybe 1/ })).toBeChecked()
    for (const option of screen.getAllByRole('checkbox')) expect(option).toBeDisabled()
  })

  it('a read-only ranked question says its landed ranking in words, with no ticks', () => {
    const ranked = testElection({
      questions: fourQuestions.questions.map((question, index) =>
        index === 0
          ? {
              ...question,
              type: undefined,
              metadata: { type: { name: 'ranked' } },
              ballotProtocol: {
                maxCount: 2,
                maxValue: 1,
                maxVoteOverwrites: 0,
                costExponent: 1,
                uniqueValues: true,
                maxTotalCost: 0,
                costFromWeight: false,
              },
            }
          : question
      ),
    })
    const state = { ...initialVoterState, answers: { '1': '0', '2': '1' }, landed: { '0': ['1', '0'] } }
    renderWithFlow(<RoomAllScreen />, flowWith({ election: ranked, state }))
    expect(screen.getByText('voter.room.you_voted')).toBeInTheDocument()
    expect(screen.queryByRole('radio', { checked: true })).not.toBeInTheDocument()
  })

  it('an anonymous vote shows the code to keep once one of its votes lands', () => {
    const { unmount } = renderWithFlow(<RoomAllScreen />, flowWith({ anonymous: true }))
    expect(screen.queryByText(/voter\.receipt\.anonymous_warning/)).not.toBeInTheDocument()
    unmount()
    renderWithFlow(<RoomAllScreen />, flowWith({ anonymous: true, voteIds: { q1: 'c81e'.padEnd(64, '0') } }))
    expect(screen.getByText(/voter\.receipt\.anonymous_warning/)).toBeInTheDocument()
  })

  it('an anonymous code is listed once, with its question, and the codes can still be copied', () => {
    const code = 'c81e'.padEnd(64, '0')
    renderWithFlow(
      <RoomAllScreen />,
      flowWith({ anonymous: true, voteIds: { q1: code }, chain: ['recorded', 'missing', 'missing', 'missing'] })
    )
    expect(screen.getAllByRole('link', { name: /^c81e/ })).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'voter.receipt.copy' })).toBeInTheDocument()
  })

  it('one open question: no "open together" kicker, and the heading speaks of one', () => {
    const one = testRoom([['closed', 'recorded'], 'open', 'toOpen', 'toOpen'])
    renderWithFlow(
      <RoomAllScreen />,
      flowWith({
        facts: testFacts({ room: one, answered: [true, true, false, false] }),
      })
    )
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('voter.room.open_title')
    expect(screen.getByRole('heading', { level: 1 })).not.toHaveTextContent('voter.room.open_title_set')
    expect(screen.queryByText('voter.room.kicker_set')).not.toBeInTheDocument()
  })

  it('casts the open questions once they are all answered', async () => {
    const flow = flowWith()
    renderWithFlow(<RoomAllScreen />, flow)
    await waitFor(() => expect(screen.getByTestId('voter-cast')).not.toHaveAttribute('aria-disabled'), {
      timeout: 3000,
    })
    fireEvent.click(screen.getByTestId('voter-cast'))
    expect(flow.castGroup).toHaveBeenCalledTimes(1)
  })

  it('keeps the cast off with none of the open questions answered', () => {
    const flow = flowWith({
      state: initialVoterState,
      facts: testFacts({ room: room(), answered: [true, false, false, false] }),
    })
    renderWithFlow(<RoomAllScreen />, flow)
    const cast = screen.getByTestId('voter-cast')
    expect(cast).toHaveAttribute('aria-disabled', 'true')
    expect(screen.queryByText('voter.room.will_abstain')).toBeNull()
    fireEvent.click(cast)
    expect(flow.castGroup).not.toHaveBeenCalled()
  })

  it('arms the cast with one open question answered, and says the empty one will not be voted', async () => {
    const flow = flowWith({
      state: { ...initialVoterState, answers: { '1': '0' }, landed: { '0': '1' } },
      facts: testFacts({ room: room(), answered: [true, true, false, false] }),
    })
    renderWithFlow(<RoomAllScreen />, flow)
    await waitFor(() => expect(screen.getByTestId('voter-cast')).not.toHaveAttribute('aria-disabled'), {
      timeout: 3000,
    })
    expect(screen.getAllByText('voter.room.will_abstain')).toHaveLength(1)
    fireEvent.click(screen.getByTestId('voter-cast'))
    expect(flow.castGroup).toHaveBeenCalledTimes(1)
  })

  it('keeps the cast off for an answer started and not valid, and points at that question', () => {
    const flow = flowWith({
      state: { ...initialVoterState, answers: { '1': '0', '2': ['1'] }, landed: { '0': '1' } },
      facts: testFacts({ room: room(), answered: [true, true, false, false] }),
    })
    renderWithFlow(<RoomAllScreen />, flow)
    const cast = screen.getByTestId('voter-cast')
    expect(cast).toHaveAttribute('aria-disabled', 'true')
    expect(cast.getAttribute('aria-describedby')).toMatch(/-help-2$/)
    expect(screen.queryByText('voter.room.will_abstain')).toBeNull()
  })

  it('keeps the cast off with nothing open, and says so', () => {
    const none = testRoom([['closed', 'recorded'], 'toOpen', 'toOpen', 'toOpen'])
    const flow = flowWith({
      facts: testFacts({ room: none, answered: [true, false, false, false] }),
    })
    renderWithFlow(<RoomAllScreen />, flow)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('voter.room.none_title')
    expect(screen.queryByText('voter.room.kicker_set')).not.toBeInTheDocument()
    const cast = screen.getByTestId('voter-cast')
    expect(cast).toHaveAttribute('aria-disabled', 'true')
    expect(document.getElementById(cast.getAttribute('aria-describedby') ?? '')?.textContent).toBe(
      'voter.room.none_body'
    )
    fireEvent.click(cast)
    expect(flow.castGroup).not.toHaveBeenCalled()
  })

  it('a paused vote shows every question disabled with the paused notice', () => {
    const paused = testRoom([['closed', 'recorded'], 'paused', 'paused', 'toOpen'], 'paused')
    renderWithFlow(<RoomAllScreen />, flowWith({ facts: testFacts({ room: paused, wholePause: true }) }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('voter.room.paused_title_set')
    expect(screen.queryByText('voter.room.open_label')).not.toBeInTheDocument()
    expect(screen.getAllByText('voter.room.state.paused')).toHaveLength(2)
  })

  it('a question that closes turns read-only in place, without remounting the screen', () => {
    const flow = flowWith()
    const ui = (value: VoterFlow) => (
      <VoterFlowContext.Provider value={value}>
        <RoomAllScreen />
      </VoterFlowContext.Provider>
    )
    const { rerender } = render(ui(flow))
    const heading = screen.getByRole('heading', { level: 1 })
    expect(screen.getAllByText('voter.room.open_label')).toHaveLength(2)
    const closed = testRoom([['closed', 'recorded'], 'open', 'closed', 'toOpen'])
    rerender(
      ui({
        ...flow,
        facts: testFacts({ room: closed, answered: [true, true, true, false] }),
      })
    )
    expect(screen.getByRole('heading', { level: 1 })).toBe(heading)
    expect(screen.getAllByText('voter.room.open_label')).toHaveLength(1)
    expect(screen.getByText('voter.room.state.closed_missed')).toBeInTheDocument()
  })
})
