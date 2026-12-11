import { screen, within } from '@testing-library/react'
import { renderWithFlow, testElection, testFacts, testFlow, testRoom } from '../test-flow'
import { initialVoterState, type RoomCast } from '../voter-flow'
import type { QuestionState } from '~utils/vote-state'
import { QuestionReadOnly } from './QuestionReadOnly'

const election = testElection({
  initialStatus: 'PAUSED',
  questions: [1, 2].map((n) => ({
    id: `q${n}`,
    title: { default: `Question ${n}` },
    description: { default: '' },
    choices: [
      { title: { default: `Yes ${n}` }, value: 0 },
      { title: { default: `No ${n}` }, value: 1 },
    ],
    type: 'singlechoice',
    status: 'ONGOING',
    metadata: { voterResults: 'shown' },
    results: { voteCount: 3, results: [['2', '1']] },
  })),
})

const renderRead = (
  rows: Array<QuestionState | [QuestionState, RoomCast]>,
  over: Partial<ReturnType<typeof testFacts>> = {}
) =>
  renderWithFlow(
    <QuestionReadOnly index={0} />,
    testFlow({ election, facts: testFacts({ room: testRoom(rows), ...over }) })
  )

describe('QuestionReadOnly, its result', () => {
  it('shows a provisional result under an open question once the voter’s vote is on chain', () => {
    renderRead([['open', 'recorded'], 'open'])
    expect(screen.getByRole('heading', { name: 'voter.room.result_provisional' })).toBeInTheDocument()
  })

  it('keeps the result of a closed question while another one is open', () => {
    renderRead([['closed', 'none'], 'open'])
    expect(screen.getByRole('heading', { name: 'voter.room.result_title' })).toBeInTheDocument()
  })

  it('shows no result under an open question whose vote is not on chain', () => {
    renderRead([['open', 'pending'], 'open'])
    expect(screen.queryByRole('heading', { name: /voter\.room\.result/ })).toBeNull()
  })

  it('shows no result once the vote is over', () => {
    renderRead([['closed', 'recorded'], 'closed'], { status: 'ENDED' })
    expect(screen.queryByRole('heading', { name: /voter\.room\.result/ })).toBeNull()
  })

  it('sets a sole leader of a closed question apart and never names a winner; a tie sets none apart', () => {
    const view = renderRead([['closed', 'none'], 'open'])
    const card = screen.getByRole('region', { name: 'voter.room.result_title' })
    expect(within(card).getByText('Yes 1').closest('[data-leading]')).not.toBeNull()
    expect(within(card).getByText('No 1').closest('[data-leading]')).toBeNull()
    expect(screen.queryByText(/winner/i)).toBeNull()
    view.unmount()
    const tie = testElection({
      ...election,
      questions: election.questions.map((question) => ({
        ...question,
        results: { voteCount: 2, results: [['1', '1']] },
      })),
    })
    renderWithFlow(
      <QuestionReadOnly index={0} />,
      testFlow({ election: tie, facts: testFacts({ room: testRoom([['closed', 'none'], 'open']) }) })
    )
    expect(document.querySelector('[data-leading]')).toBeNull()
  })

  it('shows the result in place of the options, and says the answer this session cast in words', () => {
    renderWithFlow(
      <QuestionReadOnly index={0} />,
      testFlow({
        election,
        facts: testFacts({ room: testRoom([['open', 'recorded'], 'open']) }),
        chain: ['recorded', 'missing'],
        state: { ...initialVoterState, landed: { '0': '1' } },
      })
    )
    expect(screen.getByRole('region', { name: 'voter.room.result_provisional' })).toBeInTheDocument()
    expect(screen.queryByRole('group')).toBeNull()
    expect(screen.queryByRole('radio')).toBeNull()
    expect(screen.getByText('voter.room.you_voted')).toBeInTheDocument()
  })

  it('keeps the disabled options of a question with no result to show', () => {
    renderRead(['toOpen', 'open'])
    expect(screen.queryByRole('heading', { name: /voter\.room\.result/ })).toBeNull()
    expect(within(screen.getByRole('group')).getAllByRole('radio')).toHaveLength(2)
    for (const radio of screen.getAllByRole('radio')) expect(radio).toBeDisabled()
  })
})
