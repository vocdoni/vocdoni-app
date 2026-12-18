import userEvent from '@testing-library/user-event'
import type { MemberCheckRow } from '~queries/member-imports'
import type { MemberLabel } from '~src/queries/labels'
import { render, screen } from '~src/test-utils'
import { buildLabelPlan, type LabelChoice } from './labelPlan'
import { LabelsBox } from './LabelsBox'

const label = (id: string, name: string): MemberLabel => ({
  id,
  name,
  membersCount: 0,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
})

const labels = [label('l1', 'Board'), label('l2', 'Volunteers')]

const verdicts: MemberCheckRow[] = [{ status: 'new' }, { status: 'new' }, { status: 'changed', memberId: 'm1' }]

const choice = (overrides: Partial<LabelChoice> = {}): LabelChoice => ({
  labelIds: [],
  newName: null,
  scope: 'new',
  ...overrides,
})

const planFor = (value: LabelChoice, max = 10) =>
  buildLabelPlan({ labels, max, rowCount: verdicts.length, verdicts, choice: value })

const box = (value: LabelChoice, onChange = vi.fn(), max = 10) =>
  render(<LabelsBox labels={labels} max={max} choice={value} onChange={onChange} plan={planFor(value, max)} />)

describe('LabelsBox', () => {
  it('offers the labels as pills and "A new one", and says labels are only added', () => {
    box(choice())

    expect(screen.getByText('Label the members of this file')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Board' })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'A new one' })).not.toBeChecked()
    expect(screen.getByText('Labels are only added: nothing is taken off a member.')).toBeInTheDocument()
  })

  it('hides the scope and the summary until a label is chosen', () => {
    box(choice())

    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    expect(screen.queryByText(/will be added to/)).not.toBeInTheDocument()
  })

  it('reports the id of the label ticked, and keeps the others ticked', async () => {
    const onChange = vi.fn()
    box(choice({ labelIds: ['l2'] }), onChange)

    await userEvent.click(screen.getByRole('checkbox', { name: 'Board' }))
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ labelIds: ['l2', 'l1'] }))
  })

  it('shows the name input with a required error while "A new one" has no name', async () => {
    box(choice({ newName: '' }))

    expect(await screen.findByText('The label needs a name.')).toBeInTheDocument()
    expect(screen.getByLabelText('Name of the new label')).toBeInvalid()
  })

  it('shows the name rules errors for a name too long or already taken', async () => {
    const { unmount } = box(choice({ newName: 'x'.repeat(29) }))
    expect(await screen.findByText('The name is too long. Keep it to 28 characters or fewer.')).toBeInTheDocument()
    unmount()

    box(choice({ newName: 'board' }))
    expect(await screen.findByText('You already have a label with this name.')).toBeInTheDocument()
  })

  it('accepts a valid new name without an error, and reports what is typed', async () => {
    const onChange = vi.fn()
    box(choice({ newName: 'Soci' }), onChange)

    expect(screen.getByLabelText('Name of the new label')).toBeValid()
    await userEvent.type(screen.getByLabelText('Name of the new label'), 'a')
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ newName: 'Socia' }))
  })

  it('switches the scope to everyone in the file', async () => {
    const onChange = vi.fn()
    box(choice({ labelIds: ['l1'] }), onChange)

    await userEvent.click(screen.getByRole('radio', { name: 'Everyone in the file (3 members)' }))
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ scope: 'all' }))
  })

  it('sums up the labels and the members they reach', async () => {
    box(choice({ labelIds: ['l1'] }))

    expect(await screen.findByText('«Board» will be added to 2 new members.')).toBeInTheDocument()
  })

  it('sums up everyone in the file when the scope is all', async () => {
    box(choice({ labelIds: ['l1'], scope: 'all' }))

    expect(
      await screen.findByText('«Board» will be added to every member in the file (3 members).')
    ).toBeInTheDocument()
  })

  it('states there is no room when a new label does not fit', async () => {
    box(choice({ newName: 'Soci' }), vi.fn(), 2)

    expect(await screen.findByRole('alert')).toHaveTextContent('There is no room for this label.')
  })
})
