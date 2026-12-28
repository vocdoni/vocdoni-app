import userEvent from '@testing-library/user-event'
import { render, screen } from '~src/test-utils'
import type { MemberLabel } from '~src/queries/labels'
import { LabelPills } from './LabelPills'

const label = (id: string, name: string): MemberLabel => ({
  id,
  name,
  membersCount: 0,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
})

const labels = [label('l1', 'Board'), label('l2', 'Volunteers')]

describe('LabelPills', () => {
  it('ticks the labels whose ids are selected', () => {
    render(<LabelPills labels={labels} selected={['l2']} onToggle={() => {}} />)

    expect(screen.getByRole('checkbox', { name: 'Board' })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Volunteers' })).toBeChecked()
  })

  it('reports the id of the label clicked', async () => {
    const onToggle = vi.fn()
    render(<LabelPills labels={labels} selected={[]} onToggle={onToggle} />)

    await userEvent.click(screen.getByRole('checkbox', { name: 'Board' }))
    expect(onToggle).toHaveBeenCalledWith('l1')
  })

  it('cannot be changed while disabled', async () => {
    const onToggle = vi.fn()
    render(<LabelPills labels={labels} selected={[]} onToggle={onToggle} disabled />)

    await userEvent.click(screen.getByRole('checkbox', { name: 'Board' }))
    expect(onToggle).not.toHaveBeenCalled()
  })
})
