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
  /** The spreadsheet row number of the header found automatically, before the admin picks another */
  autoHeaderRowNumber: number
  /** Every row of the file, trimmed and blank ones included, so another header row can be picked */
  grid: string[][]
  /** The spreadsheet row number of `grid[0]` */
  gridFirstRowNumber: number
  fixes: TableFix[]
}

export type ReadTableOptions = {
  /** Whether a cell is a header we know (a member field). Helps tell the header row from a title. */
  isKnownHeader?: (cell: string) => boolean
  /** The name of a column whose header cell is empty, from its letter ("Column C") */
  untitledColumn?: (letter: string) => string
  /** The index in the rows of the header, when the admin picked it instead of finding it */
  headerIndex?: number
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

/** Whether the first part of a day-first-looking date is the day (dmy) or the month (mdy). */
export type DateOrder = 'dmy' | 'mdy'

const isValidDate = (year: number, month: number, day: number) => {
  if (month < 1 || month > 12 || day < 1) return false
  return day <= new Date(Date.UTC(year, month, 0)).getUTCDate()
}

/** The year of a date part: a two-digit one is in the past (85 is 1985, 12 is 2012). */
const fullYear = (year: string, today: Date): number => {
  if (year.length !== 4) {
    const century = Math.floor(today.getFullYear() / 100) * 100
    return century + Number(year) > today.getFullYear() ? century - 100 + Number(year) : century + Number(year)
  }
  return Number(year)
}

/** The day and the month of the two parts of a date, in the order the admin's file uses. */
const dayAndMonth = (first: number, second: number, order: DateOrder): [number, number] =>
  order === 'mdy' ? [second, first] : [first, second]

/**
 * A birth date as YYYY-MM-DD, reading its parts in `order` (31/12/1990 or 1.2.85 are day-first by default);
 * a part above 12 can only be a day, so it is swapped in. Two-digit years are in the past. `null` when
 * unreadable: it's then sent as is.
 */
export const normaliseDate = (
  value: string,
  today: Date = new Date(),
  order: DateOrder = 'dmy'
): { date: string; dayFirst: boolean } | null => {
  const trimmed = value.trim()
  const yearFirst = YEAR_FIRST.exec(trimmed)
  if (yearFirst) {
    const [year, month, day] = yearFirst.slice(1).map(Number)
    return isValidDate(year, month, day) ? { date: `${year}-${pad(month)}-${pad(day)}`, dayFirst: false } : null
  }
  const parts = DAY_FIRST.exec(trimmed)
  if (!parts) return null
  let [day, month] = dayAndMonth(Number(parts[1]), Number(parts[2]), order)
  const swapped = month > 12 && day <= 12
  if (swapped) [day, month] = [month, day]
  const year = fullYear(parts[3], today)
  // Read day-first unless the order says otherwise, and a swap flips which part was the day
  const dayFirst = (order === 'dmy') !== swapped
  return isValidDate(year, month, day) ? { date: `${year}-${pad(month)}-${pad(day)}`, dayFirst } : null
}

/** How many of the first birth dates are read, to tell which order the file uses. */
const DATE_ORDER_SAMPLE = 200

/** How many of the first dates are valid day-first and how many month-first. */
const countDateOrders = (values: string[], today: Date): Record<DateOrder, number> => {
  const counts: Record<DateOrder, number> = { dmy: 0, mdy: 0 }
  for (const value of values
    .map((text) => text.trim())
    .filter(Boolean)
    .slice(0, DATE_ORDER_SAMPLE)) {
    const parts = DAY_FIRST.exec(value)
    if (!parts) continue
    const year = fullYear(parts[3], today)
    for (const order of ['dmy', 'mdy'] as const) {
      const [day, month] = dayAndMonth(Number(parts[1]), Number(parts[2]), order)
      if (isValidDate(year, month, day)) counts[order]++
    }
  }
  return counts
}

/**
 * The order of the day and month in the file's dates: `mdy` only when more of its dates are valid
 * month-first than day-first, so an ambiguous file (03/11/1987) stays day-first.
 */
export const detectDateOrder = (values: string[], today: Date = new Date()): DateOrder => {
  const counts = countDateOrders(values, today)
  return counts.mdy > counts.dmy ? 'mdy' : 'dmy'
}

/** Whether the dates read the same either way round, so the order is a guess. */
export const dateOrderDoubt = (values: string[], today: Date = new Date()): boolean => {
  const counts = countDateOrders(values, today)
  return counts.dmy === counts.mdy && counts.dmy > 0
}

const LEADING_ZEROS = /^0\d+$/

/**
 * Turns raw rows (blank ones included, so row numbers hold) into a table: trims every cell, finds the
 * header row (or takes `headerIndex`) and drops columns with neither a header nor data.
 */
export const buildTable = (
  rawRows: string[][],
  { isKnownHeader, untitledColumn = (letter) => `Column ${letter}`, headerIndex: chosen }: ReadTableOptions = {},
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

  const autoHeaderIndex = findHeaderRow(rows, isKnownHeader)
  if (autoHeaderIndex < 0) throw new ErrorMissingHeader()
  const headerIndex = chosen ?? autoHeaderIndex
  if (headerIndex < 0 || headerIndex >= rows.length) throw new ErrorMissingHeader()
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
    autoHeaderRowNumber: firstRowNumber + autoHeaderIndex,
    grid: rows,
    gridFirstRowNumber: firstRowNumber,
    fixes,
  }
}

/**
 * The same table with another row as its header, rebuilt from the rows kept in `grid`. The fixes
 * that came from reading the file stay; the ones about the header and the data are counted again.
 */
export const retable = (
  table: Table,
  headerRowNumber: number,
  { untitledColumn }: Pick<ReadTableOptions, 'untitledColumn'> = {}
): Table => {
  const rebuilt = buildTable(
    table.grid,
    { untitledColumn, headerIndex: headerRowNumber - table.gridFirstRowNumber },
    table.gridFirstRowNumber
  )
  return {
    ...rebuilt,
    fileName: table.fileName,
    autoHeaderRowNumber: table.autoHeaderRowNumber,
    fixes: [
      ...table.fixes.filter(({ kind }) => kind === 'encoding'),
      ...rebuilt.fixes.filter(({ kind }) => kind === 'title_rows'),
      // Trimmed when the file was read, so the grid has nothing left to trim
      ...table.fixes.filter(({ kind }) => kind === 'trimmed'),
      ...rebuilt.fixes.filter(({ kind }) => kind === 'leading_zeros'),
    ],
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
