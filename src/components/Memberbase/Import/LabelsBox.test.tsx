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

// Two new members and one matched member, all sent
const verdicts: MemberCheckRow[] = [{ status: 'new' }, { status: 'new' }, { status: 'changed', memberId: 'm1' }]

const choice = (overrides: Partial<LabelChoice> = {}): LabelChoice => ({
  labelIds: [],
  newName: null,
  scope: 'new',
  ...overrides,
})

const planFor = (value: LabelChoice, max = 10, sent = verdicts) =>
  buildLabelPlan({ labels, max, rows: sent.map((_, row) => row), verdicts: sent, choice: value })

const box = (value: LabelChoice, onChange = vi.fn(), max = 10, sent = verdicts) =>
  render(<LabelsBox labels={labels} max={max} choice={value} onChange={onChange} plan={planFor(value, max, sent)} />)

describe('LabelsBox', () => {
  it('offers the labels as pills and "A new one", and says labels are only added', () => {
    box(choice())

    expect(screen.getByText('Label the members of this file')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Board' })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'A new one' })).not.toBeChecked()
    expect(screen.getByText('Labels are only added: nothing is taken off a member.')).toBeInTheDocument()
  })

  it('shows no scope and says what to pick until a label is chosen', () => {
    box(choice())

    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    expect(screen.getByText('Pick a label, or type the name of the new one.')).toBeInTheDocument()
  })

  it('reports the id of the label ticked, and keeps the others ticked', async () => {
    const onChange = vi.fn()
    box(choice({ labelIds: ['l2'] }), onChange)

    await userEvent.click(screen.getByRole('checkbox', { name: 'Board' }))
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ labelIds: ['l2', 'l1'] }))
  })

  it('waits until the name field is left before it says the name is needed', async () => {
    box(choice({ newName: '' }))

    expect(screen.queryByText('The label needs a name.')).not.toBeInTheDocument()
    await userEvent.click(screen.getByLabelText('Name of the new label'))
    await userEvent.tab()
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

  it('sums up one label and the members it reaches', async () => {
    box(choice({ labelIds: ['l1'] }))

    expect(await screen.findByText('«Board» to 2 members.')).toBeInTheDocument()
  })

  it('says the rest already have it when some members have it', async () => {
    box(choice({ labelIds: ['l1'], scope: 'all' }))

    expect(await screen.findByText('«Board» to 2 members. The rest already have it.')).toBeInTheDocument()
  })

  it('gives one figure when the labels reach the same members', async () => {
    box(choice({ labelIds: ['l1'], newName: 'Soci' }))

    expect(
      await screen.findByText('«Board» and «Soci» to 2 members. The new label is created when the import starts.')
    ).toBeInTheDocument()
  })

  it('shows a single scope when every sent member is new', async () => {
    box(choice({ labelIds: ['l1'] }), vi.fn(), 10, [{ status: 'new' }, { status: 'new' }])

    expect(await screen.findByRole('radio', { name: 'All 2 members in the file are new' })).toBeInTheDocument()
    expect(screen.getAllByRole('radio')).toHaveLength(1)
  })

  it('states there is no room when a new label does not fit', async () => {
    box(choice({ newName: 'Soci' }), vi.fn(), 2)

    expect(await screen.findByRole('alert')).toHaveTextContent('There is no room for this label.')
  })
})
