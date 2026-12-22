import userEvent from '@testing-library/user-event'
import type { Table } from '~components/Spreadsheet/readTable'
import { render, screen } from '~src/test-utils'
import { FileSummary } from './FileSummary'

const BLANK = ['', '', '', '', '']

// The grid starts at row 3, so the header at row 10 is its eighth row
const table: Table = {
  fileName: 'members.csv',
  header: ['Name', 'Email'],
  rows: [['Ada', 'ada@x.org']],
  rowNumbers: [11],
  headerRowNumber: 10,
  autoHeaderRowNumber: 10,
  grid: [BLANK, BLANK, ['Club list', '', '', '', ''], BLANK, BLANK, BLANK, BLANK, ['Name', 'Email', '', '', '']],
  gridFirstRowNumber: 3,
  fixes: [],
}

describe('FileSummary', () => {
  it('offers the first non-blank rows and the header row, with their real row numbers', async () => {
    const user = userEvent.setup()
    render(<FileSummary table={table} action={null} headerRow={{ onPick: vi.fn(() => true) }} />)

    await user.click(screen.getByRole('button', { name: 'Change the header row' }))

    const choices = screen.getAllByRole('radio')
    expect(choices).toHaveLength(2)
    expect(screen.getByRole('radio', { name: /^Row 5/ })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /^Row 10/ })).toBeChecked()
    expect(screen.queryByRole('radio', { name: /^Row 3/ })).toBeNull()
    expect(screen.queryByRole('radio', { name: /^Row 6/ })).toBeNull()
  })
})
