import { useState } from 'react'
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

const boxCheckbox = () => screen.getByRole('checkbox', { name: 'Label the members of this file' })

describe('LabelsBox', () => {
  it('starts closed, and opens with its checkbox to offer the labels as pills and "A new one"', async () => {
    box(choice())

    expect(boxCheckbox()).not.toBeChecked()
    expect(screen.queryByRole('checkbox', { name: 'Board' })).not.toBeInTheDocument()

    await userEvent.click(boxCheckbox())
    expect(screen.getByRole('checkbox', { name: 'Board' })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'A new one' })).not.toBeChecked()
  })

  it('shows no label group and no scope until the box is ticked', async () => {
    box(choice())

    expect(screen.queryByText('Which labels')).not.toBeInTheDocument()
    expect(screen.queryByText('Who gets them')).not.toBeInTheDocument()

    await userEvent.click(boxCheckbox())
    expect(screen.getByText('Which labels')).toBeInTheDocument()
    expect(screen.getByText('Who gets them')).toBeInTheDocument()
  })

  it('says labels are only added while the scope is everyone', async () => {
    const { unmount } = box(choice({ labelIds: ['l1'], scope: 'all' }))
    expect(await screen.findByText('Labels are only added: nothing is taken off a member.')).toBeInTheDocument()
    unmount()

    box(choice({ labelIds: ['l1'], scope: 'new' }))
    expect(await screen.findByRole('radio', { name: 'Only the 2 new members' })).toBeInTheDocument()
    expect(screen.queryByText('Labels are only added: nothing is taken off a member.')).not.toBeInTheDocument()
  })

  it('starts open when the choice has a label, and unticking clears the labels and keeps the scope', async () => {
    const onChange = vi.fn()
    box(choice({ labelIds: ['l1'], scope: 'all' }), onChange)

    expect(boxCheckbox()).toBeChecked()
    await userEvent.click(boxCheckbox())

    expect(onChange).toHaveBeenCalledWith({ labelIds: [], newName: null, scope: 'all' })
    expect(screen.queryByText('Which labels')).not.toBeInTheDocument()
  })

  it('shows the free labels line only when the limit is near or reached', async () => {
    const { unmount } = box(choice(), vi.fn(), 7)
    await userEvent.click(boxCheckbox())
    expect(screen.queryByText(/labels free/)).not.toBeInTheDocument()
    unmount()

    box(choice(), vi.fn(), 3)
    await userEvent.click(boxCheckbox())
    expect(screen.getByText('1 of 3 labels free')).toBeInTheDocument()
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

    await userEvent.click(
      screen.getByRole('radio', { name: 'All 3 in the file: the new ones and the ones you already have' })
    )
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ scope: 'all' }))
  })

  it('sums up one label and the members it reaches in a full sentence', async () => {
    box(choice({ labelIds: ['l1'] }))

    expect(await screen.findByText('“Board” will be added to 2 members.')).toBeInTheDocument()
  })

  it('says the rest already have it when some members have it', async () => {
    box(choice({ labelIds: ['l1'], scope: 'all' }), vi.fn(), 10, [
      { status: 'new' },
      { status: 'changed', memberId: 'm1', newLabels: ['l1'] },
      { status: 'unchanged', memberId: 'm2', newLabels: [] },
    ])

    expect(await screen.findByText('“Board” will be added to 2 members. The rest already have it.')).toBeInTheDocument()
  })

  it('says everyone already has the labels instead of "to 0 members"', async () => {
    box(choice({ labelIds: ['l1'], scope: 'all' }), vi.fn(), 10, [
      { status: 'unchanged', memberId: 'm1', newLabels: [] },
      { status: 'unchanged', memberId: 'm2', newLabels: [] },
    ])

    expect(await screen.findByText('Everyone already has “Board”.')).toBeInTheDocument()
  })

  it('lists a figure per label when the labels reach different members', async () => {
    box(choice({ labelIds: ['l1', 'l2'], scope: 'all' }), vi.fn(), 10, [
      { status: 'new' },
      { status: 'changed', memberId: 'm1', newLabels: ['l1'] },
      { status: 'changed', memberId: 'm2', newLabels: ['l1', 'l2'] },
    ])

    expect(
      await screen.findByText(
        'Labels will be added: “Board” to 3 members and “Volunteers” to 2 members. The rest already have them.'
      )
    ).toBeInTheDocument()
  })

  it('gives one figure when the labels reach the same members', async () => {
    box(choice({ labelIds: ['l1'], newName: 'Soci' }))

    expect(
      await screen.findByText(
        '“Board” and “Soci” will be added to 2 members. The new label is created when the import starts.'
      )
    ).toBeInTheDocument()
  })

  it('shows a single scope when every sent member is new', async () => {
    box(choice({ labelIds: ['l1'] }), vi.fn(), 10, [{ status: 'new' }, { status: 'new' }])

    expect(await screen.findByRole('radio', { name: 'All 2 members in the file are new' })).toBeInTheDocument()
    expect(screen.getAllByRole('radio')).toHaveLength(1)
  })

  it('offers the scope of the members already there when none is new', async () => {
    box(choice({ labelIds: ['l1'] }), vi.fn(), 10, [
      { status: 'changed', memberId: 'm1' },
      { status: 'unchanged', memberId: 'm2' },
    ])

    expect(await screen.findByRole('radio', { name: 'All 2 members in the file' })).toBeInTheDocument()
    expect(screen.getAllByRole('radio')).toHaveLength(1)
  })

  it('states there is no room when a new label does not fit', async () => {
    box(choice({ newName: 'Soci' }), vi.fn(), 2)

    expect(await screen.findByRole('alert')).toHaveTextContent('There is no room for this label.')
  })

  it('counts the labels the column creates against the free slots, and stops offering "A new one" without room', async () => {
    const column = { values: ['Soci', 'Soci', 'Soci'], picked: ['Soci'] }
    const value = choice()
    const plan = buildLabelPlan({
      labels,
      max: 3,
      rows: [0, 1, 2],
      verdicts,
      choice: value,
      column,
    })
    render(<LabelsBox labels={labels} max={3} choice={value} onChange={vi.fn()} plan={plan} />)
    await userEvent.click(boxCheckbox())

    expect(
      await screen.findByText('You have no free labels. Delete one under Labels to create another.')
    ).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: 'A new one' })).not.toBeInTheDocument()
  })

  it('does not count the box name against itself when the column picks the same name', async () => {
    const value = choice({ newName: 'Soci' })
    const plan = buildLabelPlan({
      labels,
      max: 3,
      rows: [0, 1, 2],
      verdicts,
      choice: value,
      column: { values: ['Soci', '', ''], picked: ['Soci'] },
    })
    render(<LabelsBox labels={labels} max={3} choice={value} onChange={vi.fn()} plan={plan} />)

    expect(await screen.findByText('1 of 3 labels free')).toBeInTheDocument()
  })

  it('waits for a new blur after "A new one" is toggled off and on', async () => {
    const Harness = () => {
      const [value, setValue] = useState(choice({ newName: '' }))
      return <LabelsBox labels={labels} max={10} choice={value} onChange={setValue} plan={planFor(value)} />
    }
    render(<Harness />)

    await userEvent.click(screen.getByLabelText('Name of the new label'))
    await userEvent.tab()
    expect(await screen.findByText('The label needs a name.')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('checkbox', { name: 'A new one' }))
    await userEvent.click(screen.getByRole('checkbox', { name: 'A new one' }))
    expect(screen.queryByText('The label needs a name.')).not.toBeInTheDocument()
  })
})
