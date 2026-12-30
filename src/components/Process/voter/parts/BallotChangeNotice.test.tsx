import { fireEvent, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { render } from '~src/test-utils'
import { BallotChangeProvider, useBallotChange } from '../ballot-change-context'
import { VoterFlowContext, type VoterFlow } from '../flow-context'
import { testElection, testFacts, testFlow, testRoom } from '../test-flow'
import { BallotChangeNotice, BallotEditedNote, BallotEditedTag, VotedChanges } from './BallotChangeNotice'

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

  it('takes in a correction made before the voter reaches the ballot without a notice', () => {
    flow = testFlow({ screen: { kind: 'identify' } })
    const { rerender } = render(ui, { wrapper: Wrapper })
    flow = testFlow({ screen: { kind: 'identify' }, election: corrected() })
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

describe('VotedChanges', () => {
  const ui = (
    <>
      <BallotChangeNotice />
      <VotedChanges />
    </>
  )
  const edited = () => ({ ...corrected(), contentUpdatedAt: '2026-12-20T10:00:00Z' })
  const toggle = () => screen.queryByTestId('ballot-changes-toggle')

  it('opens the list of what was corrected since the vote, with nothing to take in', () => {
    flow = testFlow()
    const { rerender } = render(ui, { wrapper: Wrapper })
    // The correction lands while the cast is sent: it still reads as one since the vote.
    flow = testFlow({ screen: { kind: 'sending' }, election: edited() })
    rerender(ui)
    flow = testFlow({ screen: { kind: 'voted' }, election: edited() })
    rerender(ui)

    expect(screen.queryByTestId('ballot-changed')).toBeNull()
    expect(screen.getByTestId('ballot-edited-note')).toBeInTheDocument()
    expect(screen.queryByTestId('ballot-changes')).toBeNull()
    expect(toggle()).toHaveAttribute('aria-expanded', 'false')

    fireEvent.click(toggle()!)
    const list = screen.getByTestId('ballot-changes')
    expect(list).toHaveTextContent('Question two')
    expect(list).toHaveTextContent(/vote_valid|still valid/)
    expect(list.querySelector('button')).toBeNull()
    expect(toggle()).toHaveAttribute('aria-expanded', 'true')

    // The results and back, or the vote closing, keep the list.
    flow = testFlow({ screen: { kind: 'results', state: 'provisional' }, election: edited() })
    rerender(ui)
    expect(toggle()).toBeNull()
    flow = testFlow({ screen: { kind: 'alreadyVoted' }, election: edited() })
    rerender(ui)
    expect(toggle()).toBeInTheDocument()
  })

  it('shows the date alone when the voter voted on the corrected ballot', () => {
    flow = testFlow({ election: edited() })
    const { rerender } = render(ui, { wrapper: Wrapper })
    flow = testFlow({ screen: { kind: 'voted' }, election: edited() })
    rerender(ui)
    expect(screen.getByTestId('ballot-edited-note')).toBeInTheDocument()
    expect(toggle()).toBeNull()
  })

  it('treats a walk with nothing left to cast as voted, and one with a question left as voting', () => {
    const walk = (left: boolean, election = testElection()) =>
      testFlow({
        screen: { kind: 'summary' },
        election,
        facts: testFacts({ room: testRoom([['open', 'recorded'], left ? 'open' : ['open', 'recorded']]) }),
      })
    flow = walk(false)
    const { rerender } = render(ui, { wrapper: Wrapper })
    flow = walk(false, corrected())
    rerender(ui)
    expect(toggle()).toBeInTheDocument()
    expect(screen.queryByTestId('ballot-changed')).toBeNull()

    flow = walk(true, corrected())
    rerender(ui)
    expect(toggle()).toBeNull()
    expect(screen.getByTestId('ballot-changed')).toBeInTheDocument()
  })

  it('does not call a vote the chain does not hold valid', () => {
    flow = testFlow({ screen: { kind: 'voted' } })
    const lost = <VotedChanges lost />
    const { rerender } = render(lost, { wrapper: Wrapper })
    flow = testFlow({ screen: { kind: 'voted' }, election: corrected() })
    rerender(lost)
    fireEvent.click(toggle()!)
    expect(screen.getByTestId('ballot-changes')).not.toHaveTextContent(/vote_valid|still valid/)
  })
})
