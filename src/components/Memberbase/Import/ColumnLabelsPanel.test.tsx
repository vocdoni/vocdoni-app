import userEvent from '@testing-library/user-event'
import { render, screen } from '~src/test-utils'
import { ColumnLabelsPanel, type ColumnLabelsPanelProps } from './ColumnLabelsPanel'

const column: ColumnLabelsPanelProps['column'] = {
  values: [
    { value: 'Soci', members: 2, state: 'existing', existing: 'Soci' },
    { value: 'Amics', members: 3, state: 'new' },
    { value: 'Vells', members: 1, state: 'no_room' },
    { value: 'x'.repeat(29), members: 1, state: 'invalid', error: 'too_long' },
  ],
  more: 2,
  remaining: 0,
}

const panel = (picked: string[] = [], onChange = vi.fn()) =>
  render(<ColumnLabelsPanel max={3} column={column} picked={picked} onChange={onChange} />)

describe('ColumnLabelsPanel', () => {
  it('shows each value with what it becomes, as its description', () => {
    panel()

    expect(screen.getByRole('checkbox', { name: 'Soci' })).toHaveAccessibleDescription(
      '2 members · you already have “Soci”'
    )
    expect(screen.getByRole('checkbox', { name: 'Amics' })).toHaveAccessibleDescription('3 members · new label')
    expect(screen.getByRole('checkbox', { name: 'Vells' })).toHaveAccessibleDescription('1 member · no room')
  })

  it('ticks a value and reports the picked values', async () => {
    const onChange = vi.fn()
    panel(['Soci'], onChange)

    await userEvent.click(screen.getByRole('checkbox', { name: 'Amics' }))
    expect(onChange).toHaveBeenCalledWith(['Soci', 'Amics'])

    await userEvent.click(screen.getByRole('checkbox', { name: 'Soci' }))
    expect(onChange).toHaveBeenLastCalledWith([])
  })

  it('cannot pick a value with no room or an invalid name', async () => {
    const onChange = vi.fn()
    panel([], onChange)

    expect(screen.getByRole('checkbox', { name: 'Vells' })).toBeDisabled()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Vells' }))
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByRole('checkbox', { name: 'x'.repeat(29) })).toHaveAccessibleDescription(
      '1 member · The name is too long. Keep it to 28 characters or fewer.'
    )
  })

  it('says how many values are left out, that there is no room, and that no more labels can be created', () => {
    panel()

    expect(screen.getByText('And 2 more values, with few members. They get no label.')).toBeInTheDocument()
    expect(
      screen.getByText(
        'There is no room for more new labels. You can still tick the values you already have as a label.'
      )
    ).toBeInTheDocument()
    expect(screen.getByText('You have reached 3 labels, the most there can be.')).toBeInTheDocument()
  })

  it('says how many labels can still be created, up to the most there can be', () => {
    render(<ColumnLabelsPanel max={10} column={{ ...column, remaining: 3 }} picked={[]} onChange={vi.fn()} />)

    expect(screen.getByText('You can create 3 more labels, up to 10 in all.')).toBeInTheDocument()
  })
})
