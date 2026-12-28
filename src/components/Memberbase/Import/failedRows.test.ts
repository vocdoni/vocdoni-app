import { csvDialect, toCsv } from '~utils/csv'
import type { ColumnTarget } from './autoMatch'
import type { MemberRecord } from './detectIssues'
import { failedRowsSheet, mapFailedRows, parseJobError } from './failedRows'

describe('parseJobError', () => {
  it('reads the line and what was wrong', () => {
    expect(parseJobError('line 3: invalid email "x": mail: missing @')).toEqual({
      line: 3,
      lineEnd: null,
      reason: 'email',
      message: 'invalid email "x": mail: missing @',
    })
    expect(parseJobError('something broke')).toEqual({
      line: null,
      lineEnd: null,
      reason: 'other',
      message: 'something broke',
    })
  })

  it('reads a failed batch as the range of lines it covers, without naming a reason', () => {
    expect(parseJobError('lines 1-200: E11000 duplicate key error')).toEqual({
      line: 1,
      lineEnd: 200,
      reason: 'batch',
      message: 'E11000 duplicate key error',
    })
  })
})

describe('mapFailedRows', () => {
  // The header sits on row 3 (two title rows above), row 5 is blank, and table row 1 was a duplicate left out
  const table = {
    header: ['Nom', 'Correu'],
    rows: [
      ['Anna', 'a@'],
      ['Anna', 'a@'],
      ['Pere', 'p@x.org'],
    ],
    rowNumbers: [4, 6, 7],
  }
  const sourceRows = [0, 2]

  it('maps each job line to the row number in the spreadsheet', () => {
    const { rows, unplaced } = mapFailedRows(
      ['line 1: invalid email "a@"', 'line 2: invalid phone number', 'line 9: ?', 'oops'],
      sourceRows,
      table
    )
    expect(rows.map(({ rowNumber, tableRow }) => ({ rowNumber, tableRow }))).toEqual([
      { rowNumber: 4, tableRow: 0 },
      { rowNumber: 7, tableRow: 2 },
    ])
    expect(unplaced.map((error) => error.message)).toEqual(['?', 'oops'])
  })

  it('lists the contacts left out before sending on their own rows, ahead of the server errors', () => {
    const { rows } = mapFailedRows(['line 2: invalid phone number'], sourceRows, table, [{ row: 2, reason: 'email' }])
    expect(rows).toEqual([
      {
        tableRow: 2,
        rowNumber: 7,
        reasons: [
          { line: null, lineEnd: null, reason: 'email', message: '' },
          { line: 2, lineEnd: null, reason: 'phone', message: 'invalid phone number' },
        ],
      },
    ])
  })

  it('places every row of a failed batch, and keeps the ones without a row apart', () => {
    const { rows, unplaced } = mapFailedRows(
      ['lines 1-2: E11000 duplicate key', 'lines 8-9: E11000'],
      sourceRows,
      table
    )
    expect(rows.map(({ tableRow, reasons }) => ({ tableRow, reasons: reasons.map((r) => r.reason) }))).toEqual([
      { tableRow: 0, reasons: ['batch'] },
      { tableRow: 2, reasons: ['batch'] },
    ])
    expect(unplaced.map((error) => error.reason)).toEqual(['batch'])
  })

  it('keeps a full-name column as written in the file', () => {
    const file = { header: ['Nom i cognoms', 'Correu'], rows: [['Anna Puig', 'a@']] }
    const targets: ColumnTarget[] = ['fullName', 'email']
    const records: MemberRecord[] = [{ email: 'anna@x.org' }]
    const { rows } = mapFailedRows(['line 1: invalid email "a@"'], [0], table)
    const csv = toCsv(
      failedRowsSheet(file, targets, records, rows, 'Problem', () => 'The email is not valid'),
      csvDialect('es')
    )
    expect(csv).toBe('﻿Nom i cognoms;Correu;Problem\r\nAnna Puig;anna@x.org;The email is not valid\r\n')
  })

  it('builds a CSV with the kept columns, the review fixes and the problem', () => {
    const file = {
      header: ['Nom', 'Correu', 'Contrasenya', 'Notes', 'Ignored'],
      rows: [['Anna', 'a@', 's3cret', 'Soci', 'x']],
    }
    const targets: ColumnTarget[] = ['name', 'email', 'password', 'extra', 'skip']
    // The admin fixed the email in the review: the download carries the fix
    const records: MemberRecord[] = [{ name: 'Anna', email: 'anna@x.org', password: 's3cret' }]
    const { rows } = mapFailedRows(['line 1: invalid email "a@"'], [0], table)
    const csv = toCsv(
      failedRowsSheet(file, targets, records, rows, 'Problem', () => 'The email is not valid'),
      csvDialect('es')
    )
    expect(csv).toBe('﻿Nom;Correu;Notes;Problem\r\nAnna;anna@x.org;Soci;The email is not valid\r\n')
    expect(csv).not.toContain('s3cret')
  })
})
