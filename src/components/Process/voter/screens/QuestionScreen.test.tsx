import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import {
  MetadataVerificationContext,
  type MetadataVerificationContextValue,
} from '~components/Process/MetadataVerification/context'
import { VOTER_CAST_ARM_MS } from '../live'
import { renderWithFlow, testFacts, testFlow, testRoom } from '../test-flow'
import { VoterFlowContext, type VoterFlow } from '../flow-context'
import { initialVoterState, type RoomFacts } from '../voter-flow'
import { render } from '~src/test-utils'
import { QuestionScreen } from './QuestionScreen'

vi.mock('../parts/QuestionBody', () => ({
  QuestionBody: ({ index }: { index: number }) => <h1>Question {index + 1}</h1>,
}))

// Whether the last cast was refused for a stale ballot; the reload itself is BallotUpdateProvider's.
const ballotUpdate = vi.hoisted(() => ({ updated: false }))
vi.mock('~components/Process/BallotUpdate', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~components/Process/BallotUpdate')>()),
  useBallotUpdate: () => ({ updated: ballotUpdate.updated, report: () => {}, clear: () => {} }),
}))

const answered = { ...initialVoterState, answers: { '0': '1', '1': '0' } }
const OPEN = testRoom(['open', 'open'])
const flowOn = (room: RoomFacts, over: Partial<VoterFlow> = {}) =>
  testFlow({
    walk: [0, 1],
    state: answered,
    facts: testFacts({ room, answered: [true, true] }),
    ...over,
  })

describe('QuestionScreen, votable', () => {
  it('arms "Vote" after a moment, casts this question once, and stays off while casting', async () => {
    const flow = flowOn(OPEN)
    const { unmount } = renderWithFlow(<QuestionScreen index={0} votable />, flow)
    expect(screen.getByTestId('voter-cast')).toHaveAttribute('aria-disabled')
    fireEvent.click(screen.getByTestId('voter-cast'))
    expect(flow.castQuestion).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.getByTestId('voter-cast')).not.toHaveAttribute('aria-disabled'))
    expect(screen.getByTestId('voter-cast')).toHaveTextContent('voter.walk.vote')
    fireEvent.click(screen.getByTestId('voter-cast'))
    expect(flow.castQuestion).toHaveBeenCalledTimes(1)
    expect(flow.castQuestion).toHaveBeenCalledWith(0)
    unmount()
    renderWithFlow(<QuestionScreen index={0} votable />, flowOn(OPEN, { casting: true }))
    await waitFor(() => expect(screen.getByTestId('voter-cast')).toBeDisabled())
  })

  it('the armed "Vote" is described by the finality note', async () => {
    renderWithFlow(<QuestionScreen index={0} votable />, flowOn(OPEN))
    await waitFor(() => expect(screen.getByTestId('voter-cast')).not.toHaveAttribute('aria-disabled'))
    expect(screen.getByRole('button', { name: 'voter.walk.vote' })).toHaveAccessibleDescription('voter.review.note')
  })

  it('"Abstain on this question" sends nothing and moves to the next step; "Previous" goes back', () => {
    const flow = flowOn(OPEN)
    renderWithFlow(<QuestionScreen index={1} votable />, flow)
    expect(screen.getByText(/voter\.walk\.abstain_note/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'voter.room.read_prev' }))
    expect(flow.goTo).toHaveBeenCalledWith({ name: 'question', index: 0 })
    expect(flow.clearAnswer).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'voter.walk.abstain' }))
    expect(flow.goTo).toHaveBeenCalledWith({ name: 'summary' })
    expect(flow.castQuestion).not.toHaveBeenCalled()
  })

  it('"Abstain on this question" clears this question\'s answer before moving on', () => {
    const flow = flowOn(OPEN)
    renderWithFlow(<QuestionScreen index={1} votable />, flow)
    fireEvent.click(screen.getByRole('button', { name: 'voter.walk.abstain' }))
    expect(flow.clearAnswer).toHaveBeenCalledTimes(1)
    expect(flow.clearAnswer).toHaveBeenCalledWith(1)
    expect(vi.mocked(flow.clearAnswer).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(flow.goTo).mock.invocationCallOrder[0]
    )
  })

  it('a locked question offers "Try again" and "Next", and no abstention', () => {
    const flow = flowOn(testRoom([['open', 'pending'], 'open']), {
      lockedNotice: (id) => (id === 'q1' ? 'vote.pending_resend' : undefined),
    })
    renderWithFlow(<QuestionScreen index={0} votable />, flow)
    expect(screen.getByTestId('voter-cast')).toHaveTextContent('voter.review.retry')
    expect(screen.queryByRole('button', { name: 'voter.walk.abstain' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'voter.walk.next' }))
    expect(flow.goTo).toHaveBeenCalledWith({ name: 'question', index: 1 })
    expect(flow.clearAnswer).not.toHaveBeenCalled()
  })

  it('shows a failed cast of this question, and no other question', () => {
    const failed = { ...answered, castError: 'errors.vote_failed', castQuestionId: 'q1' }
    const { unmount } = renderWithFlow(<QuestionScreen index={0} votable />, flowOn(OPEN, { state: failed }))
    expect(screen.getByRole('alert')).toHaveTextContent('errors.vote_failed')
    unmount()
    renderWithFlow(<QuestionScreen index={1} votable />, flowOn(OPEN, { state: failed }))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('a cast refused for a stale ballot: says the ballot was updated, not the error', () => {
    ballotUpdate.updated = true
    try {
      const stale = { ...answered, castError: 'errors.vote_failed_unknown', castQuestionId: 'q1' }
      renderWithFlow(<QuestionScreen index={0} votable />, flowOn(OPEN, { state: stale }))
      expect(screen.getByRole('alert')).toHaveTextContent('The ballot has been updated')
      expect(screen.queryByText('errors.vote_failed_unknown')).toBeNull()
    } finally {
      ballotUpdate.updated = false
    }
  })

  it('keeps the cast off while the ballot content is checked, and when it does not match', async () => {
    const withGate = (gate: MetadataVerificationContextValue['gate']) => {
      const flow = flowOn(OPEN)
      const value: MetadataVerificationContextValue = {
        enabled: true,
        source: 'saas',
        pending: gate === 'pending',
        checking: false,
        failed: false,
        gate,
        retry: () => {},
        srcFor: (url) => url,
      }
      return {
        flow,
        ...renderWithFlow(
          <MetadataVerificationContext.Provider value={value}>
            <QuestionScreen index={0} votable />
          </MetadataVerificationContext.Provider>,
          flow
        ),
      }
    }
    const pending = withGate('pending')
    expect(screen.getByRole('status')).toHaveTextContent('Checking the ballot content')
    // Past the arming delay: only the gate keeps it off.
    await act(() => new Promise((resolve) => setTimeout(resolve, VOTER_CAST_ARM_MS + 50)))
    expect(screen.getByTestId('voter-cast')).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(screen.getByTestId('voter-cast'))
    expect(pending.flow.castQuestion).not.toHaveBeenCalled()
    pending.unmount()
    withGate('blocked')
    expect(screen.getByRole('alert')).toHaveTextContent(/doesn't match what the organizer committed/)
    expect(screen.getByTestId('voter-cast')).toHaveAttribute('aria-disabled', 'true')
  })
})

describe('QuestionScreen, read-only', () => {
  it('a question not open yet: its state and "Next", no ballot and no cast', () => {
    const flow = flowOn(testRoom(['toOpen', 'open']))
    renderWithFlow(<QuestionScreen index={0} votable={false} />, flow)
    expect(screen.getByTestId('voter-screen')).toHaveAttribute('data-votable', 'false')
    expect(screen.queryByTestId('voter-cast')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'voter.walk.next' }))
    expect(flow.goTo).toHaveBeenCalledWith({ name: 'question', index: 1 })
    expect(flow.clearAnswer).not.toHaveBeenCalled()
  })

  it('the last question of the walk leads to the summary', () => {
    renderWithFlow(<QuestionScreen index={1} votable={false} />, flowOn(testRoom(['open', 'toOpen'])))
    expect(screen.getByRole('button', { name: 'voter.walk.to_summary' })).toBeInTheDocument()
  })

  describe('its record', () => {
    it('a lost vote says it was not recorded', () => {
      renderWithFlow(<QuestionScreen index={0} votable={false} />, flowOn(testRoom([['closed', 'lost'], 'open'])))
      expect(screen.getByRole('alert')).toHaveTextContent('voter.room.lost_title')
      expect(screen.queryByText('voter.results.check_vote')).toBeNull()
    })

    it('an unconfirmed vote says so and asks the check again', () => {
      const flow = flowOn(testRoom([['closed', 'unknown'], 'open']))
      renderWithFlow(<QuestionScreen index={0} votable={false} />, flow)
      expect(screen.getByRole('alert')).toHaveTextContent('voter.room.unconfirmed_title')
      fireEvent.click(screen.getByText('voter.results.check_vote'))
      expect(flow.recheck).toHaveBeenCalledTimes(1)
    })

    it('an unconfirmed vote on an anonymous census opens the receipt check', () => {
      const flow = flowOn(testRoom([['closed', 'unknown'], 'open']), { anonymous: true })
      renderWithFlow(<QuestionScreen index={0} votable={false} />, flow)
      fireEvent.click(screen.getByText('voter.verify.title'))
      expect(flow.verifyReceipt).toHaveBeenCalledWith(true)
      expect(screen.queryByText('voter.results.check_vote')).toBeNull()
    })

    it('a vote that arrived too late says so, with no check', () => {
      renderWithFlow(<QuestionScreen index={0} votable={false} />, flowOn(testRoom([['closed', 'late'], 'open'])))
      expect(screen.getByRole('alert')).toHaveTextContent('voter.room.late_title')
      expect(screen.queryByText('voter.results.check_vote')).toBeNull()
      expect(screen.queryByText('voter.verify.title')).toBeNull()
    })

    it('a vote found cast from another device names no answer', () => {
      renderWithFlow(
        <QuestionScreen index={0} votable={false} />,
        flowOn(testRoom([['open', 'recorded'], 'open']), { state: { ...answered, votedElsewhere: ['q1'] } })
      )
      expect(screen.getByText('voter.room.voted_elsewhere')).toBeInTheDocument()
      const options = Array.from(screen.getByTestId('voter-screen').querySelectorAll<HTMLInputElement>('input'))
      expect(options.length).toBeGreaterThan(0)
      expect(options.some((input) => input.checked)).toBe(false)
    })
  })

  it('an anonymous census shows the code of the question cast', () => {
    renderWithFlow(
      <QuestionScreen index={0} votable={false} />,
      flowOn(testRoom([['open', 'recorded'], 'open']), { anonymous: true, voteIds: { q1: 'a3f1000000000000009c2e' } })
    )
    expect(screen.getByRole('button', { name: 'voter.receipt.copy' })).toBeInTheDocument()
  })

  it('a vote paused as a whole carries the paused notice', () => {
    renderWithFlow(
      <QuestionScreen index={0} votable={false} />,
      flowOn(testRoom(['paused', 'paused'], 'paused'), {
        facts: testFacts({ status: 'PAUSED', wholePause: true, room: testRoom(['paused', 'paused'], 'paused') }),
      })
    )
    expect(screen.getByRole('status')).toHaveTextContent('voter.paused.notice_title')
  })

  it('a question that opens elsewhere is announced with a way to it; the voter is not moved', () => {
    const first = flowOn(testRoom(['open', 'toOpen']))
    const ui = (flow: VoterFlow) => (
      <VoterFlowContext.Provider value={flow}>
        <QuestionScreen index={0} votable={false} />
      </VoterFlowContext.Provider>
    )
    const { rerender } = render(ui(flowOn(testRoom([['open', 'recorded'], 'toOpen']))))
    expect(screen.queryByText('voter.walk.opened')).toBeNull()
    const opened = flowOn(testRoom([['open', 'recorded'], 'open']))
    rerender(ui(opened))
    expect(screen.getByText(/voter\.walk\.opened/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'voter.room.vote_question' }))
    expect(opened.goTo).toHaveBeenCalledWith({ name: 'question', index: 1 })
    expect(first.goTo).not.toHaveBeenCalled()
  })
})

describe('QuestionScreen, after a cast', () => {
  it('an anonymous census shows the codes just issued, to keep now', () => {
    renderWithFlow(
      <QuestionScreen index={1} votable />,
      flowOn(testRoom([['open', 'recorded'], 'open']), {
        anonymous: true,
        state: { ...answered, justCast: true },
        voteIds: { q1: 'a3f1000000000000009c2e' },
      })
    )
    expect(screen.getByText('voter.receipt.card_note_anonymous')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'voter.receipt.copy' })).toBeInTheDocument()
  })

  it('says in a polite region when the question on screen turns votable', async () => {
    const ui = (flow: VoterFlow, votable: boolean) => (
      <VoterFlowContext.Provider value={flow}>
        <QuestionScreen index={1} votable={votable} />
      </VoterFlowContext.Provider>
    )
    const { rerender } = render(ui(flowOn(testRoom(['open', 'toOpen'])), false))
    await act(async () => rerender(ui(flowOn(OPEN), true)))
    expect(document.querySelector('[aria-live="polite"]')).toHaveTextContent('voter.walk.opened')
  })
})
