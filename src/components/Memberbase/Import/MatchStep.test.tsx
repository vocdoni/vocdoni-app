import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import type { Table as FileTable } from '~components/Spreadsheet/readTable'
import { render, screen, within } from '~src/test-utils'
import type { ColumnTarget } from './autoMatch'
import { MatchStep } from './MatchStep'

const table: FileTable = {
  fileName: 'socis.csv',
  header: ['Nom', 'Correu', 'Naixement', 'Quota'],
  rows: [
    ['Ferrer Sala, Anna', 'anna@x.org', '03/11/1987', '10'],
    ['Vila Roca, Pere', 'pere@x.org', '12/01/1990', '20'],
  ],
  rowNumbers: [2, 3],
  headerRowNumber: 1,
  autoHeaderRowNumber: 1,
  grid: [],
  gridFirstRowNumber: 1,
  fixes: [],
}

const stepProps = (targets: ColumnTarget[], overrides: Partial<Parameters<typeof MatchStep>[0]> = {}) => ({
  table,
  targets,
  autoMatched: 0,
  nameOrder: 'name-first' as const,
  dateOrder: 'dmy' as const,
  onChange: vi.fn(),
  onNameOrderChange: vi.fn(),
  onDateOrderChange: vi.fn(),
  onCancel: vi.fn(),
  onContinue: vi.fn(),
  labels: { labels: [], max: 10, newName: null, picked: [], onPickedChange: vi.fn() },
  ...overrides,
})

// Keeps the targets in state, as the wizard does, so a change moves the rows
const Harness = ({ initial, onChange }: { initial: ColumnTarget[]; onChange: (targets: ColumnTarget[]) => void }) => {
  const [targets, setTargets] = useState(initial)
  return (
    <MatchStep
      {...stepProps(targets, {
        onChange: (next) => {
          setTargets(next)
          onChange(next)
        },
      })}
    />
  )
}

const continueButton = () => screen.getByRole('button', { name: 'Continue: check the members' })

describe('MatchStep', () => {
  it('splits a full name, labelling the parts, and gives it back as a single field', async () => {
    const user = userEvent.setup()
    const props = stepProps(['fullName', 'email', 'birthDate', 'skip'])
    render(<MatchStep {...props} />)

    expect(screen.getByText(/Anna \(First name\), Ferrer Sala \(Last name\)/)).toBeInTheDocument()
    expect(screen.getByText('Split at the comma')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'A single field' }))
    expect(props.onChange).toHaveBeenCalledWith(['name', 'email', 'birthDate', 'skip'])
  })

  it('says the comma splits only when most values carry one', async () => {
    const plain: FileTable = {
      ...table,
      rows: [
        ['Anna Ferrer', 'a@x.org', '', ''],
        ['Pere Vila', 'p@x.org', '', ''],
      ],
    }
    render(<MatchStep {...stepProps(['fullName', 'email', 'birthDate', 'skip'], { table: plain })} />)

    expect(await screen.findByText('The last one or two words are the last name(s)')).toBeInTheDocument()
  })

  it('reports the order of a full name', async () => {
    const user = userEvent.setup()
    const props = stepProps(['fullName', 'email', 'birthDate', 'skip'], {
      table: { ...table, rows: [['Anna Ferrer', 'a@x.org', '', ''], ...table.rows] },
    })
    render(<MatchStep {...props} />)

    await user.click(screen.getByRole('radio', { name: 'Last name first' }))
    expect(props.onNameOrderChange).toHaveBeenCalledWith('surname-first')
  })

  it('does not offer the word order when every value carries a comma, which already splits it', () => {
    render(<MatchStep {...stepProps(['fullName', 'email', 'birthDate', 'skip'])} />)

    expect(screen.getByText('Split at the comma')).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: 'Last name first' })).toBeNull()
  })

  it('sets the weight of a column name in the table, so a left-out row can lighten it', () => {
    render(<MatchStep {...stepProps(['name', 'skip', 'surname', 'birthDate'])} />)

    expect(screen.getByText('Nom', { selector: 'label' })).toHaveAttribute('data-name')
  })

  it('takes the name out when a full name is chosen elsewhere', async () => {
    const user = userEvent.setup()
    const props = stepProps(['name', 'skip', 'surname', 'birthDate'])
    render(<MatchStep {...props} />)

    await user.click(screen.getByRole('combobox', { name: 'Nom' }))
    await user.click(await screen.findByRole('option', { name: 'First and last name together (split in two)' }))
    expect(props.onChange).toHaveBeenLastCalledWith(['fullName', 'skip', 'skip', 'birthDate'])
  })

  it('takes the full name out when a name or surname is chosen elsewhere', async () => {
    const user = userEvent.setup()
    const props = stepProps(['fullName', 'skip', 'email', 'birthDate'])
    render(<MatchStep {...props} />)

    await user.click(screen.getByRole('combobox', { name: 'Naixement' }))
    await user.click(await screen.findByRole('option', { name: 'Last name' }))
    expect(props.onChange).toHaveBeenLastCalledWith(['skip', 'skip', 'surname', 'birthDate'])
  })

  it('lets a full name alone unblock the step, and no name column block it', async () => {
    const user = userEvent.setup()
    const { unmount } = render(<MatchStep {...stepProps(['fullName', 'skip', 'skip', 'skip'])} />)
    expect(continueButton()).not.toHaveAttribute('aria-disabled')
    unmount()

    const props = stepProps(['email', 'skip', 'skip', 'skip'])
    render(<MatchStep {...props} />)
    expect(continueButton()).toHaveAttribute('aria-disabled', 'true')
    await user.click(continueButton())
    expect(props.onContinue).not.toHaveBeenCalled()
  })

  it('reads the dates in the order chosen', async () => {
    const user = userEvent.setup()
    const props = stepProps(['name', 'email', 'birthDate', 'skip'])
    render(<MatchStep {...props} />)

    expect(screen.getByText('We read day, month and year: “03/11/1987” is November 3, 1987.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Change the order' }))
    await user.click(screen.getByRole('radio', { name: 'Month, day, year' }))
    expect(props.onDateOrderChange).toHaveBeenCalledWith('mdy')
  })

  it('shows how a year-first date is read, without offering another order', () => {
    const iso: FileTable = {
      ...table,
      rows: [
        ['Anna Ferrer', 'anna@x.org', '1990-12-31', '10'],
        ['Pere Vila', 'pere@x.org', '1987-11-03', '20'],
      ],
    }
    render(<MatchStep {...stepProps(['name', 'email', 'birthDate', 'skip'], { table: iso })} />)

    expect(screen.getByText('We read year, month and day: “1990-12-31” is December 31, 1990.')).toBeInTheDocument()
    expect(screen.queryByText('We couldn’t read a date in this column.')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try the other order' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Change the order' })).not.toBeInTheDocument()
  })

  it('keeps the order controls when another value reads either way', async () => {
    const mixed: FileTable = {
      ...table,
      rows: [
        ['Anna Ferrer', 'anna@x.org', '1990-12-31', '10'],
        ['Pere Vila', 'pere@x.org', '12/31/1990', '20'],
      ],
    }
    render(<MatchStep {...stepProps(['name', 'email', 'birthDate', 'skip'], { table: mixed })} />)

    expect(screen.getByText('We read year, month and day: “1990-12-31” is December 31, 1990.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Change the order' })).toBeInTheDocument()
  })

  it('warns when the values of an email column do not look like emails', () => {
    const emails: FileTable = {
      ...table,
      rows: [
        ['Anna', 'Pere', '', ''],
        ['Joan', 'Marta', '', ''],
      ],
    }
    render(<MatchStep {...stepProps(['name', 'email', 'skip', 'skip'], { table: emails })} />)

    expect(screen.getByText('These values don’t look like emails. Is this the right column?')).toBeInTheDocument()
  })

  it('folds the columns that are not imported after the imported ones, until they are shown', async () => {
    const user = userEvent.setup()
    render(<MatchStep {...stepProps(['name', 'email', 'birthDate', 'skip'])} />)

    expect(screen.queryByRole('combobox', { name: 'Quota' })).not.toBeInTheDocument()
    expect(screen.getByText('1 column is not imported: “Quota”. Your file is not touched.')).toBeInTheDocument()
    const show = screen.getByRole('button', { name: 'Show it' })
    expect(show).toHaveAttribute('aria-expanded', 'false')

    await user.click(show)
    const quota = screen.getByRole('combobox', { name: 'Quota' }).closest('tr') as HTMLElement
    expect(within(quota).getByText('Do not import')).toBeInTheDocument()
    const hide = screen.getByRole('button', { name: 'Hide it' })
    expect(hide).toHaveAttribute('aria-expanded', 'true')
    expect(hide.compareDocumentPosition(quota) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('mutes the row of a column left out, and not the row of an imported one', async () => {
    const user = userEvent.setup()
    render(<MatchStep {...stepProps(['name', 'email', 'birthDate', 'skip'])} />)

    const name = screen.getByRole('combobox', { name: 'Nom' }).closest('tr') as HTMLElement
    expect(name).not.toHaveAttribute('data-skipped')
    await user.click(screen.getByRole('button', { name: 'Show it' }))
    const quota = screen.getByRole('combobox', { name: 'Quota' }).closest('tr') as HTMLElement
    expect(quota).toHaveAttribute('data-skipped')
  })

  it('moves the focus to the fold row when a column is left out', async () => {
    const user = userEvent.setup()
    render(<Harness initial={['name', 'email', 'birthDate', 'skip']} onChange={vi.fn()} />)

    await user.click(screen.getByRole('combobox', { name: 'Correu' }))
    await user.click(await screen.findByRole('option', { name: 'Do not import' }))
    expect(
      screen.getByText('2 columns are not imported: “Correu” and “Quota”. Your file is not touched.')
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show them' })).toHaveFocus()
  })

  it('offers labels as a column choice, and opens the values to tick under it', async () => {
    const user = userEvent.setup()
    const props = stepProps(['name', 'email', 'birthDate', 'skip'])
    render(<MatchStep {...props} />)

    await user.click(screen.getByRole('button', { name: 'Show it' }))
    await user.click(screen.getByRole('combobox', { name: 'Quota' }))
    await user.click(await screen.findByRole('option', { name: 'Labels (you pick the values)' }))
    expect(props.onChange).toHaveBeenCalledWith(['name', 'email', 'birthDate', 'labels'])
  })

  it('ticks the values of a labels column, which the wizard keeps', async () => {
    const user = userEvent.setup()
    const props = stepProps(['name', 'email', 'birthDate', 'labels'])
    render(<MatchStep {...props} />)

    await user.click(screen.getByRole('checkbox', { name: '10' }))
    expect(props.labels.onPickedChange).toHaveBeenCalledWith(['10'])
  })
})
