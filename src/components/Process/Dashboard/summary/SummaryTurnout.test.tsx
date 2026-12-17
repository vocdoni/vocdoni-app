import type { VotingProcessResponse } from '@vocdoni/api-types'
import { render, screen, within } from '~src/test-utils'
import { SummaryTurnout } from './SummaryTurnout'
import type { SummaryModel } from './use-summary-model'

const model = (overrides: Partial<SummaryModel> = {}): SummaryModel => ({
  election: {} as VotingProcessResponse,
  byQuestion: false,
  state: 'live',
  count: 184,
  countIsFloor: false,
  countUnknown: false,
  total: 312,
  percent: 59,
  secret: false,
  endedEarly: false,
  canManage: true,
  questionStates: [],
  now: new Date(),
  ...overrides,
})

const card = () => within(screen.getByRole('region', { name: 'Who came in and who voted' }))
const fill = (name: string) => screen.getByRole('progressbar', { name }).getAttribute('aria-valuenow')

describe('SummaryTurnout', () => {
  it('measures the identified and the voters against the census', () => {
    render(<SummaryTurnout model={model({ identified: 201 })} />)

    expect(fill('In the census: 312 (members)')).toBe('100')
    expect(Number(fill('Identified: 201 (64% of the census)'))).toBeCloseTo(64.4, 1)
    expect(Number(fill('Voted: 184 (59% of the census)'))).toBeCloseTo(59, 1)
  })

  it('counts the abstention among the identified and over the census', () => {
    render(<SummaryTurnout model={model({ identified: 201 })} />)

    expect(card().getByText(/Abstention among those identified: 17/).parentElement).toHaveTextContent(
      'Abstention among those identified: 17, 8%.'
    )
    expect(card().getByText(/Abstention over the census: 128/).parentElement).toHaveTextContent(
      'Abstention over the census: 128, 41%.'
    )
    expect(card().getByText(/It does not mean they are there now/)).toBeInTheDocument()
  })

  it('leaves out what depends on the identified while that count is not served', () => {
    render(<SummaryTurnout model={model()} />)

    expect(screen.getAllByRole('progressbar')).toHaveLength(2)
    expect(card().queryByText('Identified')).toBeNull()
    expect(card().queryByText(/Abstention among those identified/)).toBeNull()
    expect(card().queryByText(/It does not mean they are there now/)).toBeNull()
    expect(card().getByText(/Abstention over the census: 128/)).toBeInTheDocument()
  })

  it('never shows fewer identified than voters', () => {
    render(<SummaryTurnout model={model({ identified: 180 })} />)

    expect(screen.getByRole('progressbar', { name: 'Identified: 184 (59% of the census)' })).toBeInTheDocument()
    expect(card().getByText(/Abstention among those identified: 0/)).toBeInTheDocument()
  })

  it('has no abstention among the identified when nobody identified', () => {
    render(<SummaryTurnout model={model({ count: 0, percent: 0, identified: 0 })} />)

    expect(card().queryByText(/Abstention among those identified/)).toBeNull()
    expect(card().getByText(/Abstention over the census: 312/).parentElement).toHaveTextContent('312, 100%.')
  })

  it.each([
    ['a vote that is not running', { state: 'ready' }],
    ['a question-by-question vote', { byQuestion: true }],
    ['no census size', { total: undefined }],
    ['an unknown count', { countUnknown: true }],
  ] as [string, Partial<SummaryModel>][])('shows nothing for %s', (_, overrides) => {
    render(<SummaryTurnout model={model({ identified: 201, ...overrides })} />)

    expect(screen.queryByRole('region', { name: 'Who came in and who voted' })).toBeNull()
  })
})
