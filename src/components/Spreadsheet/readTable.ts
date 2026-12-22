import ErrorFileTooBig from './errors/ErrorFileTooBig'
import ErrorMissingData from './errors/ErrorMissingData'
import ErrorMissingHeader from './errors/ErrorMissingHeader'
import type { ParsedRows } from './readRows'

/**
 * Reads the first sheet of a member file (CSV, XLSX, XLS or ODS) into a header and text rows, fixing
 * what spreadsheets usually get wrong on the way and recording each fix it actually made, so the
 * import can tell the admin about them.
 */

/** Something we fixed while reading, for the import receipt. */
export type TableFix =
  /** The CSV wasn't UTF-8: it was read as Windows-1252 (what Excel saves on Windows) */
  | { kind: 'encoding' }
  /** Rows above the headers (a title, a date) were left out */
  | { kind: 'title_rows'; count: number }
  /** Cells with spaces around their value */
  | { kind: 'trimmed'; count: number }
  /** Values like 00123 kept as text, so their leading zeros survive */
  | { kind: 'leading_zeros'; count: number }
  /** Day-first dates (31/12/1990) turned into 1990-12-31 */
  | { kind: 'european_dates'; count: number }

export type Table = {
  fileName: string
  header: string[]
  /** Data rows, one cell per header column, as text */
  rows: string[][]
  /** The spreadsheet row number (1-based, as the admin sees it) of each data row */
  rowNumbers: number[]
  /** The spreadsheet row number of the header */
  headerRowNumber: number
  fixes: TableFix[]
}

export type ReadTableOptions = {
  /** Whether a cell is a header we know (a member field). Helps tell the header row from a title. */
  isKnownHeader?: (cell: string) => boolean
  /** The name of a column whose header cell is empty, from its letter ("Column C") */
  untitledColumn?: (letter: string) => string
}

// MIME types mapped to extensions: dropzones accept a file when either matches, so a .csv the OS
// labels text/plain or application/octet-stream is still accepted by its name
export const SPREADSHEET_ACCEPT: Record<string, string[]> = {
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
  'application/vnd.ms-excel': ['.xls'],
  'application/vnd.oasis.opendocument.spreadsheet': ['.ods'],
  'text/csv': ['.csv'],
  'application/csv': ['.csv'],
  'text/x-comma-separated-values': ['.csv'],
}

/** How far down a title can push the header row */
const HEADER_SCAN_ROWS = 10

const isBlankRow = (row: string[]) => row.every((cell) => cell === '')

const EMAIL_LIKE = /@/
const NUMBER_LIKE = /^[+\-\d\s.,/()]+$/

/** Text that could be a column header: not a number, a date or an email, and short. */
const looksLikeHeader = (cell: string) =>
  cell !== '' && cell.length <= 64 && !EMAIL_LIKE.test(cell) && !NUMBER_LIKE.test(cell)

/**
 * The index of the header row among `rows`: the first of the first rows with two cells we know as
 * headers, else the first with two header-looking cells, else the first row with anything in it.
 * Rows above it are a title, a date, a logo's caption…
 */
export const findHeaderRow = (
  rows: string[][],
  isKnownHeader: (cell: string) => boolean = () => false,
  maxScan = HEADER_SCAN_ROWS
): number => {
  const candidates = rows
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => !isBlankRow(row))
    .slice(0, maxScan)
  if (!candidates.length) return -1
  const known = candidates.find(({ row }) => row.filter((cell) => cell && isKnownHeader(cell)).length >= 2)
  if (known) return known.index
  const headerLike = candidates.find(({ row }) => row.filter(looksLikeHeader).length >= 2)
  return (headerLike ?? candidates[0]).index
}

const pad = (value: number) => String(value).padStart(2, '0')

/** The spreadsheet column letter of a 0-based index: 0 is A, 26 is AA. */
export const columnLetter = (index: number): string =>
  (index >= 26 ? columnLetter(Math.floor(index / 26) - 1) : '') + String.fromCharCode(65 + (index % 26))

const DAY_FIRST = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4}|\d{2})$/
const YEAR_FIRST = /^(\d{4})[/.\-](\d{1,2})[/.\-](\d{1,2})$/

const isValidDate = (year: number, month: number, day: number) => {
  if (month < 1 || month > 12 || day < 1) return false
  return day <= new Date(Date.UTC(year, month, 0)).getUTCDate()
}

/**
 * A birth date as YYYY-MM-DD. Day-first dates (31/12/1990, 1.2.85) are what European spreadsheets
 * hold; a second part above 12 can only be a day, so 12/31/1990 reads month first. Two-digit years
 * are in the past. `null` when the value isn't a date we can read: it's then sent as is.
 */
export const normaliseDate = (value: string, today: Date = new Date()): { date: string; dayFirst: boolean } | null => {
  const trimmed = value.trim()
  const yearFirst = YEAR_FIRST.exec(trimmed)
  if (yearFirst) {
    const [year, month, day] = yearFirst.slice(1).map(Number)
    return isValidDate(year, month, day) ? { date: `${year}-${pad(month)}-${pad(day)}`, dayFirst: false } : null
  }
  const dayFirst = DAY_FIRST.exec(trimmed)
  if (!dayFirst) return null
  let [day, month] = [Number(dayFirst[1]), Number(dayFirst[2])]
  if (month > 12 && day <= 12) [day, month] = [month, day]
  let year = Number(dayFirst[3])
  if (dayFirst[3].length === 2) {
    const century = Math.floor(today.getFullYear() / 100) * 100
    year = century + year > today.getFullYear() ? century - 100 + year : century + year
  }
  return isValidDate(year, month, day) ? { date: `${year}-${pad(month)}-${pad(day)}`, dayFirst: true } : null
}

const LEADING_ZEROS = /^0\d+$/

/**
 * Turns raw rows (blank ones included, so row numbers hold) into a table: trims every cell, finds the
 * header row and drops columns with neither a header nor data.
 */
export const buildTable = (
  rawRows: string[][],
  { isKnownHeader, untitledColumn = (letter) => `Column ${letter}` }: ReadTableOptions = {},
  firstRowNumber = 1
): Omit<Table, 'fileName'> => {
  let trimmed = 0
  const rows = rawRows.map((row) =>
    row.map((raw) => {
      const value = (raw ?? '').trim()
      if (value !== '' && value !== raw) trimmed++
      return value
    })
  )

  const headerIndex = findHeaderRow(rows, isKnownHeader)
  if (headerIndex < 0) throw new ErrorMissingHeader()
  const titleRows = rows.slice(0, headerIndex).filter((row) => !isBlankRow(row)).length

  const data = rows
    .map((row, index) => ({ row, number: firstRowNumber + index }))
    .slice(headerIndex + 1)
    .filter(({ row }) => !isBlankRow(row))
  if (!data.length) throw new ErrorMissingData()

  const headerRow = rows[headerIndex]
  // A loop, not Math.max(...rows): spreading hundreds of thousands of arguments overflows the stack
  const width = data.reduce((max, { row }) => Math.max(max, row.length), headerRow.length)
  // Columns with a header, or with data under an empty header
  const columns = Array.from({ length: width }, (_, index) => index).filter(
    (index) => headerRow[index] || data.some(({ row }) => row[index])
  )
  const header = columns.map((index) => headerRow[index] || untitledColumn(columnLetter(index)))
  const tableRows = data.map(({ row }) => columns.map((index) => row[index] ?? ''))
  const leadingZeros = tableRows.reduce((sum, row) => sum + row.filter((cell) => LEADING_ZEROS.test(cell)).length, 0)

  const fixes: TableFix[] = []
  if (titleRows) fixes.push({ kind: 'title_rows', count: titleRows })
  if (trimmed) fixes.push({ kind: 'trimmed', count: trimmed })
  if (leadingZeros) fixes.push({ kind: 'leading_zeros', count: leadingZeros })

  return {
    header,
    rows: tableRows,
    rowNumbers: data.map(({ number }) => number),
    headerRowNumber: firstRowNumber + headerIndex,
    fixes,
  }
}

const isCsvFile = (file: File) => /\.(csv|txt)$/i.test(file.name) || /csv|text\/plain/.test(file.type)

const readBytes = (file: File): Promise<Uint8Array> =>
  typeof file.arrayBuffer === 'function'
    ? file.arrayBuffer().then((buffer) => new Uint8Array(buffer))
    : new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
        reader.onerror = () => reject(reader.error)
        reader.readAsArrayBuffer(file)
      })

/** The biggest file read, in bytes. */
export const MAX_FILE_BYTES = 50 * 1024 * 1024

// Loaded on demand, so the xlsx parser stays out of the main bundle until a file needs it.
const parseInThread = (bytes: Uint8Array, isCsv: boolean): Promise<ParsedRows> =>
  import('./readRows').then(({ parseRows }) => parseRows(bytes, isCsv))

/** Off the main thread, so a large member file does not freeze the page. */
const parseOffThread = (bytes: Uint8Array, isCsv: boolean): Promise<ParsedRows> => {
  if (typeof Worker === 'undefined') return parseInThread(bytes, isCsv)

  let worker: Worker
  try {
    worker = new Worker(new URL('./readTable.worker.ts', import.meta.url), { type: 'module' })
  } catch {
    // The constructor throws synchronously under some CSPs or without module worker support.
    return parseInThread(bytes, isCsv)
  }

  return new Promise((resolve, reject) => {
    worker.onmessage = (event: MessageEvent<ParsedRows>) => {
      worker.terminate()
      resolve(event.data)
    }
    // `onerror` means the worker could not load or crashed, so parse in-thread instead of failing the import.
    worker.onerror = (event) => {
      event.preventDefault()
      worker.terminate()
      parseInThread(bytes, isCsv).then(resolve, reject)
    }
    worker.postMessage({ bytes, isCsv })
  })
}

/** Reads a member file: decoding, delimiter, header row and cleanup included. */
export const readTable = async (file: File, options: ReadTableOptions = {}): Promise<Table> => {
  if (file.size > MAX_FILE_BYTES) throw new ErrorFileTooBig('bytes')
  const parsed = await parseOffThread(await readBytes(file), isCsvFile(file))
  if (parsed.ok === false) {
    if (parsed.tooBig) throw new ErrorFileTooBig(parsed.tooBig)
    throw new Error(parsed.message)
  }
  const table = buildTable(parsed.rows, options, parsed.firstRowNumber)
  if (parsed.encoding === 'windows-1252') table.fixes.unshift({ kind: 'encoding' })
  return { fileName: file.name, ...table }
}
