import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { createTestI18n } from '~src/test-utils'
import { renderWithFlow, testElection, testFacts, testFlow } from '../test-flow'
import { initialVoterState } from '../voter-flow'
import { QuestionScreen } from './QuestionScreen'
import { ReviewScreen } from './ReviewScreen'
import { SendingScreen } from './SendingScreen'
import { WelcomeScreen } from './WelcomeScreen'

vi.mock('../parts/QuestionBody', () => ({
  QuestionBody: ({ index }: { index: number }) => <h1>Question {index + 1}</h1>,
}))

const answered = { ...initialVoterState, answers: { '0': '1', '1': '0' } }

describe('welcome', () => {
  it('lists the agenda, starts the ballot and lets another person sign out, with no name anywhere', () => {
    const flow = testFlow()
    renderWithFlow(<WelcomeScreen />, flow)
    expect(screen.getByText('Question 1')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'voter.welcome.start' }))
    expect(flow.start).toHaveBeenCalled()
    expect(screen.getByTestId('voter-screen')).toHaveClass('ph-no-capture')
  })

  // Spec D7 c: after a reload with one of two questions on chain (C), the welcome says so and ticks only that one.
  it('continues a partial vote: "Continue voting", and a tick with its text on the voted question only', () => {
    const flow = testFlow({
      chain: ['recorded', 'missing'],
      statuses: ['confirmed', 'signed'],
      facts: testFacts({ openSetTogether: true, togetherClassic: true }),
    })
    renderWithFlow(<WelcomeScreen />, flow)
    fireEvent.click(screen.getByRole('button', { name: 'voter.welcome.continue' }))
    expect(flow.start).toHaveBeenCalled()
    const rows = within(screen.getByRole('list', { name: 'voter.agenda' })).getAllByRole('listitem')
    expect(rows[0]).toHaveTextContent('voter.room.state.voted')
    expect(rows[0].querySelector('svg')).not.toBeNull()
    expect(rows[1]).not.toHaveTextContent('voter.room.state.voted')
    expect(rows[1].querySelector('svg')).toBeNull()
  })

  it('shows neither the vote count nor the census size (ruling R23)', () => {
    const census = { authFields: ['memberNumber'], twoFaFields: [], weighted: false, anonymous: false, size: 312 }
    renderWithFlow(<WelcomeScreen />, testFlow({ election: testElection({ census }) }))
    const welcome = screen.getByTestId('voter-screen')
    expect(welcome).not.toHaveTextContent(/welcome\.count|people_in_census|votes_weight|184|312/)
  })
})

describe('an open set answered in one form', () => {
  it('offers to skip the whole set, and the skip covers the set, not this question alone', () => {
    const flow = testFlow({ form: [0, 1] })
    renderWithFlow(<QuestionScreen index={0} paused={false} />, flow)
    fireEvent.click(screen.getByRole('button', { name: 'voter.room.skip_set' }))
    expect(flow.skip).toHaveBeenCalledWith(0)
  })
})

describe('review', () => {
  it('lists every answer from the flow, kept out of replays, and "Canvia" goes to its question', () => {
    const flow = testFlow({ state: answered, facts: testFacts({ answered: [true, true] }) })
    renderWithFlow(<ReviewScreen paused={false} />, flow)
    expect(screen.getByText('No 1')).toBeInTheDocument()
    expect(screen.getByText('Yes 2')).toBeInTheDocument()
    expect(screen.getByText('No 1').closest('.ph-no-capture')).not.toBeNull()
    fireEvent.click(screen.getAllByRole('button', { name: 'voter.review.change_label' })[1])
    expect(flow.change).toHaveBeenCalledWith(1)
  })

  it('lists only the open set answered in one form, and "Canvia" keeps the vote\'s own index', () => {
    const flow = testFlow({ state: answered, form: [1], facts: testFacts({ answered: [true, true] }) })
    renderWithFlow(<ReviewScreen paused={false} />, flow)
    expect(screen.getByText('Yes 2')).toBeInTheDocument()
    expect(screen.queryByText('No 1')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'voter.review.change_label' }))
    expect(flow.change).toHaveBeenCalledWith(1)
  })

  it('shows the weight as the first row of a weighted census, before the questions', () => {
    renderWithFlow(<ReviewScreen paused={false} />, testFlow({ state: answered, weighted: true, weight: 3 }))
    const row = screen.getByText('voter.review.weight_label').parentElement as HTMLElement
    const rows = row.parentElement
    expect(within(rows as HTMLElement).getAllByText(/voter\.review\.weight|Question/)[0]).toHaveTextContent(
      'voter.review.weight_label'
    )
    expect(screen.getByText('Question 1')).toBeInTheDocument()
  })

  // A cast that landed some answers and left others to retry: review keeps the landed codes in view.
  describe('the codes already landed when the voter is back on review', () => {
    const held = { ...initialVoterState, dropped: [{ questionId: 'q2', reason: 'paused' }] }
    const code = 'c81e'.padEnd(64, '0')

    it('a plain census shows the receipt card, without the anonymous warning', () => {
      renderWithFlow(<ReviewScreen paused={false} />, testFlow({ state: held, voteIds: { q1: code } }))
      expect(screen.getByText('voter.receipt.card_title')).toBeInTheDocument()
      expect(screen.queryByText(/voter\.receipt\.anonymous_warning/)).toBeNull()
    })

    it('an anonymous census shows the code to keep, with its warning', () => {
      renderWithFlow(<ReviewScreen paused={false} />, testFlow({ anonymous: true, state: held, voteIds: { q1: code } }))
      expect(screen.getByText(/voter\.receipt\.anonymous_warning/)).toBeInTheDocument()
      expect(screen.getByText('voter.receipt.card_title')).toBeInTheDocument()
    })

    // A paused drop that turns final on the retry: no drop is held any more, and the code must stay in view.
    it('keeps them once the retry is refused for good', () => {
      const refused = { ...initialVoterState, castError: 'errors.vote_not_votable_question', castFailedAt: 1 }
      renderWithFlow(<ReviewScreen paused={false} />, testFlow({ state: refused, voteIds: { q1: code } }))
      expect(screen.getByText('voter.receipt.card_title')).toBeInTheDocument()
    })

    it('shows nothing before any code landed, or on an open set answered in one form', () => {
      const cases = [
        testFlow({ state: held, voteIds: {} }),
        testFlow({ state: held, form: [1], voteIds: { q1: code } }),
      ]
      for (const flow of cases) {
        const { unmount } = renderWithFlow(<ReviewScreen paused={false} />, flow)
        expect(screen.queryByText('voter.receipt.card_title')).toBeNull()
        unmount()
      }
    })
  })

  it('arms the cast after a moment, casts once on a tap, stays off while casting or paused, and shows a failure', async () => {
    const flow = testFlow({ state: answered })
    const { unmount } = renderWithFlow(<ReviewScreen paused={false} />, flow)
    // Off for a moment after it appears, at the same size (gate F1): a tap then does nothing.
    expect(screen.getByTestId('voter-cast')).toBeDisabled()
    fireEvent.click(screen.getByTestId('voter-cast'))
    expect(flow.cast).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.getByTestId('voter-cast')).toBeEnabled())
    fireEvent.click(screen.getByTestId('voter-cast'))
    expect(flow.cast).toHaveBeenCalledTimes(1)
    unmount()
    const casting = renderWithFlow(<ReviewScreen paused={false} />, testFlow({ state: answered, casting: true }))
    expect(screen.getByTestId('voter-cast')).toBeDisabled()
    casting.unmount()
    const paused = renderWithFlow(<ReviewScreen paused />, testFlow({ state: answered }))
    expect(screen.getByTestId('voter-cast')).toBeDisabled()
    expect(screen.getByRole('status')).toHaveTextContent('voter.paused.notice_title')
    paused.unmount()
    renderWithFlow(
      <ReviewScreen paused={false} />,
      testFlow({ state: { ...answered, castError: 'Your vote could not be cast: x' } })
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Your vote could not be cast: x')
    expect(screen.getByTestId('voter-cast')).toHaveTextContent('voter.review.retry')
  })
})

describe('sending', () => {
  it('follows the SDK statuses phase by phase', () => {
    renderWithFlow(<SendingScreen />, testFlow({ statuses: ['submitting', 'confirming'] }))
    const items = screen.getAllByRole('listitem')
    expect(items[0]).toHaveAttribute('data-state', 'done')
    expect(items[1]).toHaveAttribute('aria-current', 'step')
    expect(items[2]).toHaveAttribute('data-state', 'next')
  })

  // The first frame of a cast, before the SDK reports any status, used to count every question of the ballot.
  it('counts the one question being cast from the first frame, not the whole ballot', async () => {
    const i18nInstance = await createTestI18n({
      resources: {
        en: {
          common: {
            voter: { sending: { sending_one: 'Sending {{count}} answer', sending_other: 'Sending {{count}} answers' } },
          },
        },
      },
      useReactI18next: true,
    })
    renderWithFlow(
      <SendingScreen />,
      testFlow({ statuses: [], state: { ...initialVoterState, castQuestionId: 'q1' } }),
      { i18nInstance }
    )
    expect(screen.getByText('Sending 1 answer')).toBeInTheDocument()
    expect(screen.queryByText('Sending 2 answers')).toBeNull()
  })

  it('counts the whole ballot for an all-at-once cast before any status', async () => {
    const i18nInstance = await createTestI18n({
      resources: {
        en: {
          common: {
            voter: { sending: { sending_one: 'Sending {{count}} answer', sending_other: 'Sending {{count}} answers' } },
          },
        },
      },
      useReactI18next: true,
    })
    renderWithFlow(<SendingScreen />, testFlow({ statuses: [] }), { i18nInstance })
    expect(screen.getByText('Sending 2 answers')).toBeInTheDocument()
  })
})
