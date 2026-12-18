import userEvent from '@testing-library/user-event'
import type { MemberLabel } from '~src/queries/labels'
import { render, screen } from '~src/test-utils'
import { ColumnLabelsPanel } from './ColumnLabelsPanel'
import { type ColumnValue } from './labelPlan'

const label = (id: string, name: string): MemberLabel => ({
  id,
  name,
  membersCount: 0,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
})

const values: ColumnValue[] = [
  { value: 'Soci', members: 2, state: 'existing', existing: 'Soci' },
  { value: 'Amics', members: 3, state: 'new' },
  { value: 'Vells', members: 1, state: 'no_room' },
  { value: 'x'.repeat(29), members: 1, state: 'invalid', error: 'too_long' },
]

const panel = (picked: string[] = [], onChange = vi.fn()) =>
  render(
    <ColumnLabelsPanel labels={[label('l1', 'Soci')]} max={3} values={values} picked={picked} onChange={onChange} />
  )

describe('ColumnLabelsPanel', () => {
  it('shows each value with what it becomes', () => {
    panel()

    expect(screen.getByRole('checkbox', { name: /Soci/ })).toHaveAccessibleDescription(
      '2 members · you already have «Soci»'
    )
    expect(screen.getByRole('checkbox', { name: /Amics/ })).toHaveAccessibleDescription('3 members · new label')
    expect(screen.getByRole('checkbox', { name: /Vells/ })).toHaveAccessibleDescription('1 member · no room')
    expect(screen.getByText('2 of 3 labels free')).toBeInTheDocument()
  })

  it('ticks a value and reports the picked values', async () => {
    const onChange = vi.fn()
    panel(['Soci'], onChange)

    await userEvent.click(screen.getByRole('checkbox', { name: /Amics/ }))
    expect(onChange).toHaveBeenCalledWith(['Soci', 'Amics'])

    await userEvent.click(screen.getByRole('checkbox', { name: /Soci/ }))
    expect(onChange).toHaveBeenLastCalledWith([])
  })

  it('cannot pick a value with no room or an invalid name', async () => {
    const onChange = vi.fn()
    panel([], onChange)

    expect(screen.getByRole('checkbox', { name: /Vells/ })).toBeDisabled()
    await userEvent.click(screen.getByRole('checkbox', { name: /Vells/ }))
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByRole('checkbox', { name: /x{29}/ })).toHaveAccessibleDescription(
      '1 member · The name is too long. Keep it to 28 characters or fewer.'
    )
  })
})
