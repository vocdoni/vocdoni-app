import { render, screen } from '~src/test-utils'
import { TurnoutBar } from './TurnoutBar'

describe('TurnoutBar', () => {
  it('prints the caption and share over a ruler named by the label', () => {
    render(<TurnoutBar caption='184 of 312 voted' share='59%' value={184} max={312} label='184 of 312 people voted' />)

    expect(screen.getByText('184 of 312 voted')).toBeInTheDocument()
    expect(screen.getByText('59%')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: '184 of 312 people voted' })).toBeInTheDocument()
    expect(screen.getByText('0')).toBeInTheDocument()
    expect(screen.getByText('312')).toBeInTheDocument()
  })

  it('says once what the empty part of the bar counts', () => {
    render(
      <TurnoutBar caption='184 of 201 voted' share='92%' rest='Abstention: 17' value={184} max={201} label='turnout' />
    )

    expect(screen.getAllByText('Abstention: 17')).toHaveLength(1)
    expect(screen.getByText('92%')).toBeInTheDocument()
  })

  it('passes the ruler props through', () => {
    render(<TurnoutBar caption='400 of 312 voted' value={400} max={312} label='turnout' />)

    expect(screen.getByRole('progressbar', { name: 'turnout' })).toHaveAttribute('aria-valuenow', '100')
    expect(screen.getByText('312')).toBeInTheDocument()
  })
})
