import userEvent from '@testing-library/user-event'
import { render, screen, within } from '~src/test-utils'
import { StepRail, type StepRailItem } from './StepRail'

const items: StepRailItem[] = [
  { id: 'q1', number: '1', title: 'Comptes anuals de 2025', state: 'done', detail: 'Sí' },
  { id: 'q2', number: '2', title: 'Dues vocalies', state: 'now', current: true },
  { id: 'q3', number: '3', title: 'Ordre de les inversions', state: 'pending' },
]

describe('StepRail', () => {
  it('lists the steps in order with their answers', () => {
    render(<StepRail items={items} />)

    const rows = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(rows).toHaveLength(3)
    expect(rows[0]).toHaveTextContent('Comptes anuals de 2025')
    expect(within(rows[0]).getByText('Sí')).toBeInTheDocument()
  })

  it('marks the current step and shows a tick instead of the number on a done one', () => {
    render(<StepRail items={items} />)

    expect(screen.getByText('Dues vocalies').closest('[aria-current]')).toHaveAttribute('aria-current', 'step')
    const rows = screen.getAllByRole('listitem')
    expect(rows[0].querySelector('svg')).not.toBeNull()
    expect(rows[0]).not.toHaveTextContent('1')
    expect(rows[2]).toHaveTextContent('3')
    for (const [row, state] of [
      [rows[0], 'done'],
      [rows[1], 'now'],
      [rows[2], 'pending'],
    ] as const) {
      expect(row.firstElementChild).toHaveAttribute('data-state', state)
    }
  })

  // Spec D7 b: the step on screen is current, whatever its state; an open step elsewhere is not.
  it('puts aria-current on the step on screen, not on the open one', () => {
    render(
      <StepRail
        items={[
          { id: 'q1', number: '1', title: 'Comptes anuals de 2025', state: 'done', current: true },
          { id: 'q2', number: '2', title: 'Dues vocalies', state: 'now' },
        ]}
      />
    )
    expect(screen.getByText('Comptes anuals de 2025').closest('[aria-current]')).toHaveAttribute('aria-current', 'step')
    expect(screen.getByText('Dues vocalies').closest('[aria-current]')).toBeNull()
  })

  it('sets an open step aside while another step is on screen, and only then', () => {
    const open: StepRailItem[] = [
      { id: 'q1', number: '1', title: 'Comptes anuals de 2025', state: 'now' },
      { id: 'q2', number: '2', title: 'Dues vocalies', state: 'now' },
      { id: 'q3', number: '3', title: 'Ordre de les inversions', state: 'pending' },
    ]
    // The row and its badge carry it together.
    const asides = () =>
      screen.getAllByRole('listitem').map((item) => {
        const row = item.firstElementChild
        return [row, row?.firstElementChild].map((node) => node?.hasAttribute('data-aside'))
      })

    const { rerender } = render(<StepRail items={open} />)
    expect(asides().flat()).not.toContain(true)

    rerender(<StepRail items={[open[0], { ...open[1], current: true }, open[2]]} />)
    expect(asides()).toEqual([
      [true, true],
      [false, false],
      [false, false],
    ])
  })

  it('draws a skipped step with its number and a fold row with its count, neither current', () => {
    render(
      <StepRail
        items={[
          { id: 'q3', number: '3', title: 'Quotes 2027', state: 'skipped', detail: 'Tancada. No l’has votada.' },
          { id: 'more', number: '+4', title: '4 preguntes més', state: 'more' },
        ]}
      />
    )
    const rows = screen.getAllByRole('listitem')
    expect(rows[0]).toHaveTextContent('3')
    expect(rows[0].querySelector('svg')).toBeNull()
    expect(rows[1]).toHaveTextContent('+4')
    expect(rows[0].firstElementChild).toHaveAttribute('data-state', 'skipped')
    expect(rows[1].firstElementChild).toHaveAttribute('data-state', 'more')
    expect(screen.queryByText('Quotes 2027')?.closest('[aria-current]')).toBeNull()
  })

  it('makes a row a button when the voter can go to that step', async () => {
    const onSelect = vi.fn()
    render(<StepRail items={[{ ...items[0], onSelect }, items[1]]} />)

    await userEvent.click(screen.getByRole('button', { name: /Comptes anuals de 2025/ }))
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(screen.getAllByRole('button')).toHaveLength(1)
  })
})
