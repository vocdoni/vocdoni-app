import { fireEvent, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { render } from '~src/test-utils'
import { BallotChangeProvider, useBallotChange } from '../ballot-change-context'
import { VoterFlowContext, type VoterFlow } from '../flow-context'
import { testElection, testFlow } from '../test-flow'
import { BallotChangeNotice, BallotEditedNote, BallotEditedTag } from './BallotChangeNotice'

let flow: VoterFlow
const Wrapper = ({ children }: { children: ReactNode }) => (
  <VoterFlowContext.Provider value={flow}>
    <BallotChangeProvider>{children}</BallotChangeProvider>
  </VoterFlowContext.Provider>
)

const CastGate = () => <span data-testid='gate'>{useBallotChange()?.changes.length ? 'held' : 'open'}</span>

const ui = (
  <>
    <BallotChangeNotice />
    <CastGate />
    <BallotEditedTag index={1} />
  </>
)

const corrected = () => {
  const questions = structuredClone(testElection().questions)
  questions[1].title = { default: 'Question two' }
  return testElection({ questions })
}

describe('BallotChangeNotice', () => {
  it('holds the vote on a corrected ballot until the voter takes the change in, then tags the question', () => {
    flow = testFlow()
    const { rerender } = render(ui, { wrapper: Wrapper })
    expect(screen.queryByTestId('ballot-changed')).toBeNull()
    expect(screen.getByTestId('gate')).toHaveTextContent('open')

    flow = testFlow({ election: corrected() })
    rerender(ui)
    const notice = screen.getByTestId('ballot-changed')
    expect(notice).toHaveTextContent('Question 2')
    expect(notice).toHaveTextContent('Question two')
    expect(screen.getByTestId('gate')).toHaveTextContent('held')
    expect(screen.queryByTestId('text-changed')).toBeNull()

    fireEvent.click(screen.getByRole('button'))
    expect(screen.queryByTestId('ballot-changed')).toBeNull()
    expect(screen.getByTestId('gate')).toHaveTextContent('open')
    expect(screen.getByTestId('text-changed')).toBeInTheDocument()
  })

  it('reads a description without its markdown, with what changed in bold', () => {
    const described = (text: string) => testElection({ description: { default: text } })
    flow = testFlow({ election: described('Read the **report** first.') })
    const { rerender } = render(ui, { wrapper: Wrapper })
    flow = testFlow({ election: described('Read the **annual report** first.') })
    rerender(ui)

    const notice = screen.getByTestId('ballot-changed')
    expect(notice.querySelector('del')).toHaveTextContent(/^Read the report first\.$/)
    expect(notice.querySelector('ins')).toHaveTextContent(/^Read the annual report first\.$/)
    expect(notice.querySelector('b')).toHaveTextContent('annual')
  })

  it('takes in a correction read off the ballot without a notice', () => {
    flow = testFlow({ screen: { kind: 'voted' } })
    const { rerender } = render(ui, { wrapper: Wrapper })
    flow = testFlow({ screen: { kind: 'voted' }, election: corrected() })
    rerender(ui)
    flow = testFlow({ election: corrected() })
    rerender(ui)
    expect(screen.queryByTestId('ballot-changed')).toBeNull()
    expect(screen.getByTestId('gate')).toHaveTextContent('open')
  })

  it('shows the edit date note only with a date', () => {
    const { rerender } = render(<BallotEditedNote at={undefined} />)
    expect(screen.queryByText(/ballot_changed\.note|Changed on/)).toBeNull()
    rerender(<BallotEditedNote at='2026-12-20T10:00:00Z' />)
    expect(screen.getByText(/ballot_changed\.note|Changed on/)).toBeInTheDocument()
  })
})
