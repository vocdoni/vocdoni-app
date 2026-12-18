import { type CellObject, read, SSF, utils, type WorkSheet } from 'xlsx'
import { MAX_SHEET_ROWS } from './readLimits'

const REPLACEMENT_CHAR = '�'

export type TextEncoding = 'utf-8' | 'utf-16' | 'windows-1252'

const startsWith = (bytes: Uint8Array, magic: number[]) => magic.every((byte, i) => bytes[i] === byte)

/**
 * Decodes a text file. Excel saves "CSV" as Windows-1252 and "Unicode text" as UTF-16, and a UTF-8 file with
 * one bad byte must not be read as Windows-1252, or every accent in it is garbled.
 */
export const decodeText = (bytes: Uint8Array): { text: string; encoding: TextEncoding } => {
  if (startsWith(bytes, [0xff, 0xfe])) return { text: new TextDecoder('utf-16le').decode(bytes), encoding: 'utf-16' }
  if (startsWith(bytes, [0xfe, 0xff])) return { text: new TextDecoder('utf-16be').decode(bytes), encoding: 'utf-16' }
  // The decoder drops a UTF-8 BOM by itself, and a file that carries one is UTF-8 whatever its bytes
  if (startsWith(bytes, [0xef, 0xbb, 0xbf])) return { text: new TextDecoder('utf-8').decode(bytes), encoding: 'utf-8' }
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), encoding: 'utf-8' }
  } catch {
    // At least as many valid non-ASCII characters as broken bytes means UTF-8 with a few bad bytes. One is not
    // always enough: Windows-1252 text can hold a valid UTF-8 pair by chance, such as "Í" before a non-breaking space.
    const utf8 = new TextDecoder('utf-8').decode(bytes)
    const chars = [...utf8]
    const broken = chars.filter((char) => char === REPLACEMENT_CHAR).length
    const accents = chars.filter((char) => char > '\u007f' && char !== REPLACEMENT_CHAR).length
    if (accents >= broken) return { text: utf8, encoding: 'utf-8' }
    return { text: new TextDecoder('windows-1252').decode(bytes), encoding: 'windows-1252' }
  }
}

const DELIMITERS = [';', ',', '\t'] as const
export type Delimiter = (typeof DELIMITERS)[number]

/** Counts a delimiter on each of the first lines, ignoring the ones inside quotes. */
const countPerLine = (text: string, delimiter: string, maxLines: number) => {
  const counts: number[] = []
  let count = 0
  let quoted = false
  for (let i = 0; i < text.length && counts.length < maxLines; i++) {
    const char = text[i]
    if (char === '"') quoted = !quoted
    else if (!quoted && char === delimiter) count++
    else if (!quoted && char === '\n') {
      counts.push(count)
      count = 0
    }
  }
  if (counts.length < maxLines && count > 0) counts.push(count)
  return counts
}

/**
 * Picks the delimiter of a CSV: the one that splits the most lines into the same number of cells
 * (semicolons win over the commas inside Spanish decimals and addresses when both appear).
 */
export const sniffDelimiter = (text: string): Delimiter => {
  let best: { delimiter: Delimiter; score: number; width: number } = { delimiter: ',', score: 0, width: 0 }
  for (const delimiter of DELIMITERS) {
    const counts = countPerLine(text, delimiter, 20).filter((count) => count > 0)
    if (!counts.length) continue
    // The most common count is the row width; the score is how many lines have it
    const frequency = new Map<number, number>()
    counts.forEach((count) => frequency.set(count, (frequency.get(count) ?? 0) + 1))
    const [width, score] = [...frequency.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]
    if (score > best.score || (score === best.score && width > best.width)) best = { delimiter, score, width }
  }
  return best.delimiter
}

/** Splits CSV text into rows of cells: quoted cells may hold delimiters, quotes ("") and line breaks. */
export const parseDelimited = (text: string, delimiter: string): string[][] => {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (char === '"') quoted = false
      else cell += char
      continue
    }
    if (char === '"' && cell.trim() === '') {
      cell = ''
      quoted = true
    } else if (char === delimiter) {
      row.push(cell)
      cell = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += char
  }
  if (cell !== '' || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows
}

const pad = (value: number) => String(value).padStart(2, '0')

/** A cell as the admin sees it, with dates as YYYY-MM-DD and long numbers without exponents. */
const cellText = (cell?: CellObject): string => {
  if (!cell || cell.v === undefined || cell.v === null) return ''
  if (cell.t === 'd') {
    if (cell.v instanceof Date) return `${cell.v.getFullYear()}-${pad(cell.v.getMonth() + 1)}-${pad(cell.v.getDate())}`
    return String(cell.v).slice(0, 10)
  }
  if (cell.t === 'n' && typeof cell.v === 'number') {
    if (cell.z && SSF.is_date(cell.z)) {
      const date = SSF.parse_date_code(cell.v)
      return `${date.y}-${pad(date.m)}-${pad(date.d)}`
    }
    // General-format phone numbers and IDs would otherwise read as 3.46123E+10
    if ((!cell.z || cell.z === 'General') && Number.isInteger(cell.v)) return String(cell.v)
  }
  return cell.w ?? String(cell.v)
}

/** The columns read: a stray cell far to the right (column XFD) must not make every row that wide. */
const MAX_SHEET_COLUMNS = 256

/** The first sheet's cells as text rows, and the row number the first of them sits at. */
const sheetRows = (sheet: WorkSheet): { rows: string[][]; firstRowNumber: number } => {
  if (!sheet['!ref']) return { rows: [], firstRowNumber: 1 }
  const range = utils.decode_range(sheet['!ref'])
  const lastColumn = Math.min(range.e.c, MAX_SHEET_COLUMNS - 1)
  const rows: string[][] = []
  for (let r = range.s.r; r <= range.e.r; r++) {
    const row: string[] = []
    for (let c = 0; c <= lastColumn; c++) row.push(cellText(sheet[utils.encode_cell({ r, c })]))
    rows.push(row)
  }
  return { rows, firstRowNumber: range.s.r + 1 }
}

/** A member file's rows as text, before its header is found: the worker's reply or the in-thread result. */
export type ParsedRows =
  | { ok: true; rows: string[][]; firstRowNumber: number; encoding?: TextEncoding }
  | { ok: false; message: string; tooBig?: 'rows' }

/** Reads the first sheet's rows of a member file's bytes. Kept free of i18n imports so the worker can load it. */
export const parseRows = (bytes: Uint8Array, isCsv: boolean): ParsedRows => {
  if (isCsv) {
    const { text, encoding } = decodeText(bytes)
    const parsed = parseDelimited(text, sniffDelimiter(text))
    if (parsed.length > MAX_SHEET_ROWS) return { ok: false, message: 'over the rows limit', tooBig: 'rows' }
    return { ok: true, rows: parsed, firstRowNumber: 1, encoding }
  }
  // cellNF keeps each cell's number format, which is how a date cell tells itself apart from a number.
  // `nodim` sizes the sheet from its cells, not from what the file claims (a tiny file can claim a
  // million rows), and one row past the limit is read to tell a file that's too long.
  const workbook = read(bytes, { type: 'array', cellNF: true, nodim: true, sheetRows: MAX_SHEET_ROWS + 1 })
  const sheetData = workbook.Sheets[workbook.SheetNames[0]]
  if (!sheetData) return { ok: true, rows: [], firstRowNumber: 1 }
  const { rows, firstRowNumber } = sheetRows(sheetData)
  if (rows.length > MAX_SHEET_ROWS) return { ok: false, message: 'over the rows limit', tooBig: 'rows' }
  return { ok: true, rows, firstRowNumber }
}
