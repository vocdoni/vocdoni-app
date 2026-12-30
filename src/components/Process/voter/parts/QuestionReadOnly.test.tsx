import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ComponentsProvider } from '@vocdoni/react-components'
import { renderWithFlow, testElection, testFacts, testFlow, testRoom } from '../test-flow'
import { VOTER_COMPONENTS } from '../voter-components'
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

describe('QuestionReadOnly, its options', () => {
  // A secret multiple choice with minChoices 2 stores its blank as two copies (#2195).
  it('lists a blank group once while the question is paused', () => {
    const grouped = testElection({
      ...election,
      questions: [
        {
          ...election.questions[0],
          type: 'multichoice',
          secretUntilTheEnd: true,
          typeSetup: { maxChoices: 2, minChoices: 2, uniqueChoices: false },
          choices: [
            { title: { default: 'A' }, value: 0 },
            { title: { default: 'B' }, value: 1 },
            { title: { default: 'C' }, value: 2 },
            { title: { default: 'Blank vote' }, value: 3, blank: true },
            { title: { default: 'Blank vote' }, value: 4, blank: true },
          ],
          results: { voteCount: 0 },
        },
        election.questions[1],
      ],
    })
    renderWithFlow(
      <QuestionReadOnly index={0} />,
      testFlow({ election: grouped, facts: testFacts({ room: testRoom(['paused', 'open']) }) })
    )

    expect(screen.getAllByText('Blank vote')).toHaveLength(1)
    expect(screen.getByText('C')).toBeInTheDocument()
  })

  it('gives every image option its control, media and body hooks, so the card lays out as on the live ballot', () => {
    const pictured = testElection({
      ...election,
      questions: [
        {
          ...election.questions[0],
          choices: [
            { title: { default: 'Pictured' }, value: 0, meta: { image: { default: 'https://example.com/a.jpg' } } },
            { title: { default: 'Plain' }, value: 1 },
          ],
        },
        election.questions[1],
      ],
    })
    renderWithFlow(
      <QuestionReadOnly index={0} />,
      testFlow({ election: pictured, facts: testFacts({ room: testRoom(['paused', 'open']) }) })
    )

    const cards = Array.from(document.querySelectorAll<HTMLElement>('[data-layout="grid"]'))
    expect(cards).toHaveLength(2)
    for (const card of cards) {
      expect(card.querySelector('[data-choice-control]')).not.toBeNull()
      expect(card.querySelector('[data-choice-body]')).not.toBeNull()
    }
    const [image] = cards.filter((card) => card.querySelector('img'))
    expect(image.querySelector('[data-choice-media] img')).not.toBeNull()
  })

  it('lets the whole image be opened: only its options are unavailable, not what is beside them', async () => {
    const pictured = testElection({
      ...election,
      questions: [
        {
          ...election.questions[0],
          choices: [
            { title: { default: 'Pictured' }, value: 0, meta: { image: { default: 'https://example.com/a.jpg' } } },
            { title: { default: 'Plain' }, value: 1 },
          ],
        },
        election.questions[1],
      ],
    })
    renderWithFlow(
      <ComponentsProvider components={VOTER_COMPONENTS}>
        <QuestionReadOnly index={0} />
      </ComponentsProvider>,
      testFlow({ election: pictured, facts: testFacts({ room: testRoom(['paused', 'open']) }) })
    )

    for (const option of screen.getAllByRole('radio')) expect(option).toBeDisabled()
    const opener = screen.getByRole('button', { name: 'Show the whole image of Pictured' })
    expect(opener).toBeEnabled()
    // `aria-disabled` reaches everything inside the element that has it
    expect(opener.closest('[aria-disabled], [data-disabled]')).toBeNull()

    await userEvent.click(opener)
    expect(screen.getByRole('dialog', { name: 'Pictured' })).toBeInTheDocument()
  })

  it('gives every list option its control and body hooks', () => {
    renderWithFlow(
      <QuestionReadOnly index={0} />,
      testFlow({ election, facts: testFacts({ room: testRoom(['paused', 'open']) }) })
    )

    const cards = Array.from(document.querySelectorAll<HTMLElement>('[data-layout="list"]'))
    expect(cards).toHaveLength(2)
    for (const card of cards) {
      expect(card.querySelector('[data-choice-control]')).not.toBeNull()
      expect(card.querySelector('[data-choice-body]')).not.toBeNull()
    }
  })
})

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
