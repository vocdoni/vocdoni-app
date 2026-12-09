import { screen } from '@testing-library/react'
import { renderWithFlow, testElection, testFacts, testFlow, testRoom } from '../test-flow'
import type { RoomCast } from '../voter-flow'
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
})
