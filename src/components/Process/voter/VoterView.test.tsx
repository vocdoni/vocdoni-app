import { screen } from '@testing-library/react'
import { render } from '~src/test-utils'
import { VoterFlowContext } from './flow-context'
import { testElection, testFacts, testFlow, testRoom } from './test-flow'
import { showsLegalNotice, VoterView } from './VoterView'
import type { VoterScreen } from './voter-flow'

vi.mock('./parts/QuestionBody', () => ({
  QuestionBody: ({ index }: { index: number }) => <h2>Question {index + 1}</h2>,
}))

const election = testElection({
  initialStatus: 'PAUSED',
  questions: [1, 2, 3].map((n) => ({
    id: `q${n}`,
    title: { default: `Question ${n}` },
    description: { default: '' },
    choices: [{ title: { default: 'Yes' }, value: 0 }],
    type: 'singlechoice',
    status: 'ENDED',
  })),
})
const room = testRoom(['closed', 'closed', 'toOpen'])
const view = (screenValue: VoterScreen, browsable = false) => (
  <VoterFlowContext.Provider
    value={testFlow({
      screen: screenValue,
      moved: true,
      election,
      facts: testFacts({ room, browsable, showAll: browsable }),
    })}
  >
    <VoterView />
  </VoterFlowContext.Provider>
)

describe('VoterView, question by question', () => {
  it.each<[VoterScreen, VoterScreen]>([
    [
      { kind: 'roomMissed', index: 0 },
      { kind: 'roomMissed', index: 1 },
    ],
    [
      { kind: 'roomVoted', index: 0, record: 'recorded' },
      { kind: 'roomVoted', index: 1, record: 'recorded' },
    ],
    [
      { kind: 'voted', index: 0 },
      { kind: 'voted', index: 1 },
    ],
  ])('moves the focus to the new heading when %o turns to another question (gate-3 F9)', (from, to) => {
    const { rerender } = render(view(from))
    const first = screen.getByRole('heading', { level: 1 })
    expect(first).toHaveFocus()
    // The voter moved on (the rail, a link); then the same frame comes back for the next question.
    first.blur()
    rerender(view(to))
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()
  })

  it('shows the open set on one screen, its heading focused again when the set changes (gate-3 F9)', () => {
    const { rerender } = render(view({ kind: 'roomSet', set: [0, 1], paused: false }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(2)
    rerender(view({ kind: 'roomSet', set: [1, 2], paused: false }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()
  })

  it('a cast set that loses a question remounts on the single question, its heading focused (gate-3 F9)', () => {
    const { rerender } = render(view({ kind: 'roomVoted', index: 0, record: 'recorded', set: [0, 1] }))
    const first = screen.getByRole('heading', { level: 1 })
    expect(first).toHaveFocus()
    first.blur()
    rerender(view({ kind: 'roomVoted', index: 0, record: 'recorded' }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()
  })

  it('the open set carries no legal notice, like the question it replaces', () => {
    expect(showsLegalNotice('roomSet')).toBe(false)
  })
  it.each<VoterScreen>([
    { kind: 'question', index: 0, paused: false, set: true },
    { kind: 'review', paused: false, set: true, index: 1 },
    { kind: 'paused' },
  ])('offers the next question on %o when the vote shows every question (F9)', (screenValue) => {
    const { unmount } = render(view(screenValue, true))
    expect(screen.getByRole('button', { name: 'voter.room.read_next' })).toBeInTheDocument()
    unmount()
    render(view(screenValue))
    expect(screen.queryByRole('button', { name: 'voter.room.read_next' })).not.toBeInTheDocument()
  })
})
