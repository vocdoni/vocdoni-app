import { Card } from '@chakra-ui/react'
import type { VotingProcessQuestion, VotingProcessResponse } from '@vocdoni/api-types'
import type { ReactElement } from 'react'
import { render, screen } from '~src/test-utils'
import { ClosedQuestionRow } from './by-question/ClosedQuestionRow'
import { QuestionIdentifiedTurnout, questionIdentified } from './QuestionIdentifiedTurnout'
import { AllAtOnceRow } from './QuestionRows'
import type { SummaryModel } from './use-summary-model'

const question = (overrides: Record<string, unknown> = {}) =>
  ({
    id: 'q1',
    title: { default: 'Do you approve the accounts?' },
    choices: [
      { title: { default: 'Yes' }, value: 0 },
      { title: { default: 'No' }, value: 1 },
    ],
    type: 'singlechoice',
    secretUntilTheEnd: false,
    status: 'ONGOING',
    results: { voteCount: 231, results: [['188', '43']] },
    ...overrides,
  }) as unknown as VotingProcessQuestion

const model = (questions: VotingProcessQuestion[], overrides: Partial<SummaryModel> = {}): SummaryModel => ({
  election: { id: '0xabc', census: { size: 312 }, questions } as unknown as VotingProcessResponse,
  byQuestion: false,
  state: 'live',
  count: 231,
  countUnknown: false,
  total: 312,
  percent: 74,
  secret: false,
  endedEarly: false,
  canManage: true,
  questionStates: [],
  now: new Date(),
  ...overrides,
})

// The rows are card rows.
const renderRow = (row: ReactElement) => render(<Card.Root>{row}</Card.Root>)

describe('questionIdentified', () => {
  it('is the identified count of the vote for a question everyone can vote', () => {
    expect(questionIdentified(question(), 252)).toBe(252)
  })

  it('is unknown without the count, when nobody identified and for a question with its own electorate', () => {
    expect(questionIdentified(question(), undefined)).toBeUndefined()
    expect(questionIdentified(question(), 0)).toBeUndefined()
    expect(questionIdentified(question({ eligibleMemberIds: ['a', 'b'] }), 252)).toBeUndefined()
  })
})

describe('QuestionIdentifiedTurnout', () => {
  it('says how many of the identified voted and how many abstained, over the bar', () => {
    render(<QuestionIdentifiedTurnout votes={231} identified={252} number={1} closed />)

    expect(screen.getByText('231 of the 252 identified members voted').parentElement).toHaveTextContent(
      '231 of the 252 identified members voted, 92%'
    )
    expect(screen.getByText('Abstention: 21, 8%')).toBeInTheDocument()
    const bar = screen.getByRole('progressbar', {
      name: '231 of the 252 identified members voted on question 1, 92%.',
    })
    expect(Number(bar.getAttribute('aria-valuenow'))).toBeCloseTo(91.7, 1)
  })

  it('speaks in the present while the question can still be voted', () => {
    render(<QuestionIdentifiedTurnout votes={231} identified={252} number={1} closed={false} />)

    expect(screen.getByText('231 of the 252 identified members have voted')).toBeInTheDocument()
  })

  it('never counts fewer identified than voters', () => {
    render(<QuestionIdentifiedTurnout votes={231} identified={200} number={1} closed />)

    expect(screen.getByText('231 of the 231 identified members voted')).toBeInTheDocument()
    expect(screen.getByText('Abstention: 0, 0%')).toBeInTheDocument()
  })
})

describe('a question row with the identified count', () => {
  it('all at once: replaces the turnout over the census and the blank line', () => {
    const questions = [question()]
    renderRow(<AllAtOnceRow question={questions[0]} index={0} model={model(questions, { identified: 252 })} />)

    expect(screen.getByText('231 of the 252 identified members have voted')).toBeInTheDocument()
    expect(screen.queryByText('Turnout: 231 of 312')).toBeNull()
    expect(screen.queryByText('Nobody left it blank.')).toBeNull()
    expect(screen.getAllByRole('progressbar', { name: /identified members/ })).toHaveLength(1)
  })

  it('all at once: keeps the turnout over the census without the count', () => {
    const questions = [question()]
    renderRow(<AllAtOnceRow question={questions[0]} index={0} model={model(questions)} />)

    expect(screen.getByText('Turnout: 231 of 312')).toBeInTheDocument()
    expect(screen.getByText('Nobody left it blank.')).toBeInTheDocument()
    expect(screen.queryByText(/identified members/)).toBeNull()
  })

  it('all at once: keeps the turnout over its own electorate for a question not everyone can vote', () => {
    const questions = [question({ eligibleMemberIds: Array.from({ length: 240 }, (_, index) => `m${index}`) })]
    renderRow(<AllAtOnceRow question={questions[0]} index={0} model={model(questions, { identified: 252 })} />)

    expect(screen.getByText('Turnout: 231 of 240')).toBeInTheDocument()
    expect(screen.queryByText(/identified members/)).toBeNull()
  })

  it('question by question: a closed question shows it under its bars, in the past', () => {
    const props = { question: question({ status: 'ENDED' }), number: 2, weighted: false, expanded: true }
    renderRow(<ClosedQuestionRow {...props} electorate={312} identified={252} onToggle={() => {}} />)

    expect(screen.getByText('231 of the 252 identified members voted')).toBeInTheDocument()
    expect(screen.queryByText('Turnout: 231 of 312')).toBeNull()
  })
})
