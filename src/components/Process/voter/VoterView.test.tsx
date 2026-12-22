import { screen, within } from '@testing-library/react'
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
const view = (screenValue: VoterScreen, together = false) => (
  <VoterFlowContext.Provider
    value={testFlow({
      screen: screenValue,
      moved: true,
      election,
      walk: together ? [] : [0, 1, 2],
      facts: testFacts({ room, openSetTogether: together }),
    })}
  >
    <VoterView />
  </VoterFlowContext.Provider>
)

describe('VoterView', () => {
  it('moves the focus to the new heading when the walk turns to another question', () => {
    const { rerender } = render(view({ kind: 'question', index: 0, votable: false }))
    const first = screen.getByRole('heading', { level: 1 })
    expect(first).toHaveFocus()
    first.blur()
    rerender(view({ kind: 'question', index: 1, votable: false }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()
  })

  it('a question that turns votable in place keeps the focus where it was', () => {
    const { rerender } = render(view({ kind: 'question', index: 2, votable: false }))
    const next = screen.getByRole('button', { name: 'voter.walk.to_summary' })
    next.focus()
    rerender(view({ kind: 'question', index: 2, votable: true }))
    expect(screen.getByRole('heading', { level: 2, name: 'Question 3' })).not.toHaveFocus()
    expect(document.activeElement).not.toBe(screen.queryByRole('heading', { level: 1 }))
  })

  it('shows the rail and the strip on a question of the walk', () => {
    render(view({ kind: 'question', index: 0, votable: false }))
    const rail = screen.getByRole('complementary', { name: 'voter.agenda' })
    expect(within(rail).getByText('Question 1').closest('[aria-current]')).toHaveAttribute('aria-current', 'step')
    expect(document.querySelector('[data-part="strip"]')).not.toBeNull()
  })

  it("shows the summary in the centred column, with the vote's head and no rail", () => {
    render(view({ kind: 'summary' }))
    expect(screen.getByTestId('voter-screen')).toHaveAttribute('data-screen', 'summary')
    expect(screen.queryByRole('complementary')).toBeNull()
    expect(document.querySelector('[data-part="strip"]')).toHaveTextContent('Assemblea General')
    expect(document.querySelector('[data-part="column-head"]')).toHaveTextContent('Assemblea General')
    expect(document.querySelector('[data-part="strip"]')).not.toHaveTextContent('voter.progress.question')
  })

  it('shows the open set on one screen, its heading focused again when the set changes', () => {
    const { rerender } = render(view({ kind: 'roomSet', set: [0, 1] }, true))
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(2)
    rerender(view({ kind: 'roomSet', set: [1, 2] }, true))
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()
  })

  it('the walk and the open set carry no legal notice, the screens around them do', () => {
    expect(showsLegalNotice('roomSet')).toBe(false)
    expect(showsLegalNotice('question')).toBe(false)
    expect(showsLegalNotice('summary')).toBe(false)
    expect(showsLegalNotice('identify')).toBe(true)
  })
})
