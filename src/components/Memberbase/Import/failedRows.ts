import type { Table } from '~components/Spreadsheet/readTable'
import type { ColumnTarget } from './autoMatch'
import type { MemberRecord } from './detectIssues'
import type { DroppedContact } from './payload'

/** Which value the backend dropped from a row; `batch` is a failed insert of several members */
export type FailureReason = 'email' | 'phone' | 'birth_date' | 'batch' | 'other'

export type JobError = {
  /** 1-based position of the member in the list that was sent, when the error names one */
  line: number | null
  /** The last position of a `batch` error: it names the members from `line` to `lineEnd` */
  lineEnd: number | null
  reason: FailureReason
  /** The backend's own text (English, may quote the value): kept for anything we can't explain */
  message: string
}

/** A file row the import couldn't take whole */
export type FailedRow = {
  /** Index into the table's rows */
  tableRow: number
  /** The row number in the admin's spreadsheet */
  rowNumber: number
  reasons: JobError[]
}

const LINE_PREFIX = /^lines? (\d+)(?:-(\d+))?:\s*([\s\S]*)$/

const reasonOf = (message: string): FailureReason => {
  if (/email/i.test(message)) return 'email'
  if (/phone/i.test(message)) return 'phone'
  if (/birth ?date/i.test(message)) return 'birth_date'
  return 'other'
}

/** Reads an import job error: `line 12: invalid email "x": …`, or `lines 1-200: …` for a batch */
export const parseJobError = (error: string): JobError => {
  const match = LINE_PREFIX.exec(error.trim())
  const message = match ? match[3] : error.trim()
  const lineEnd = match?.[2] ? Number(match[2]) : null
  // A failed batch may have stored some of its members: its text can't say which
  const reason = lineEnd === null ? reasonOf(message) : 'batch'
  return { line: match ? Number(match[1]) : null, lineEnd, reason, message }
}

/** The table rows of the members a job error names, in order: a batch names a range of them */
const rowsOf = ({ line, lineEnd }: JobError, sourceRows: number[]): number[] => {
  if (!line) return []
  const rows: number[] = []
  for (let n = line; n <= (lineEnd ?? line); n++) if (sourceRows[n - 1] !== undefined) rows.push(sourceRows[n - 1])
  return rows
}

/**
 * The file rows behind the job errors and the contacts left out before sending. `sourceRows[n]` is the
 * table row the n-th member sent came from, so title rows, blank rows and duplicates left out don't shift
 * the row numbers.
 */
export const mapFailedRows = (
  errors: string[] = [],
  sourceRows: number[],
  table: Pick<Table, 'rowNumbers'>,
  dropped: DroppedContact[] = []
): { rows: FailedRow[]; unplaced: JobError[] } => {
  const byRow = new Map<number, FailedRow>()
  const unplaced: JobError[] = []
  const place = (tableRow: number, error: JobError) => {
    const row = byRow.get(tableRow) ?? { tableRow, rowNumber: table.rowNumbers[tableRow], reasons: [] }
    row.reasons.push(error)
    byRow.set(tableRow, row)
  }
  // Left out before the request, so they come first in the row's reasons
  for (const { row, reason } of dropped) place(row, { line: null, lineEnd: null, reason, message: '' })
  for (const error of errors.map(parseJobError)) {
    const tableRows = rowsOf(error, sourceRows)
    if (tableRows.length) tableRows.forEach((tableRow) => place(tableRow, error))
    else unplaced.push(error)
  }
  return { rows: [...byRow.values()].sort((a, b) => a.tableRow - b.tableRow), unplaced }
}

/**
 * The columns a failed row keeps: the matched ones, the extra info, the labels and a full name, which are written
 * as they were in the file. A password is never written back out, and a column left as "Don't import" is
 * not part of the member.
 */
const keptColumns = (targets: ColumnTarget[]) =>
  targets.flatMap((target, column) => (target === 'skip' || target === 'password' ? [] : [{ column, target }]))

/**
 * The failed rows as the admin's own kept columns plus a "Problem" one, ready for `toCsv`. Matched
 * values come from the reviewed records, so the fixes made in the review are in the file.
 */
export const failedRowsSheet = (
  table: Pick<Table, 'header' | 'rows'>,
  targets: ColumnTarget[],
  records: MemberRecord[],
  failed: FailedRow[],
  problemHeader: string,
  describe: (error: JobError) => string
): string[][] => {
  const columns = keptColumns(targets)
  return [
    [...columns.map(({ column }) => table.header[column]), problemHeader],
    ...failed.map((row) => [
      ...columns.map(({ column, target }) =>
        target === 'extra' || target === 'fullName' || target === 'labels'
          ? (table.rows[row.tableRow][column] ?? '')
          : (records[row.tableRow][target] ?? '')
      ),
      row.reasons.map(describe).join(' · '),
    ]),
  ]
}
