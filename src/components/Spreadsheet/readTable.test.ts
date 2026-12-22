import { CFB, utils, write } from 'xlsx'
import ErrorFileTooBig from './errors/ErrorFileTooBig'
import { decodeText, type ParsedRows, parseDelimited, parseRows, sniffDelimiter } from './readRows'
import {
  buildTable,
  columnLetter,
  dateOrderDoubt,
  detectDateOrder,
  findHeaderRow,
  MAX_FILE_BYTES,
  normaliseDate,
  readTable,
  retable,
  type Table,
} from './readTable'

/** A stand-in for the module worker that runs the real parser, as the browser would off-thread. */
class FakeWorker {
  static instances: FakeWorker[] = []
  static reply: ((bytes: Uint8Array, isCsv: boolean) => ParsedRows) | null = null
  onmessage: ((event: MessageEvent<ParsedRows>) => void) | null = null
  onerror: ((event: ErrorEvent) => void) | null = null
  terminated = false

  constructor(
    public url: URL,
    public options?: WorkerOptions
  ) {
    FakeWorker.instances.push(this)
  }

  postMessage({ bytes, isCsv }: { bytes: Uint8Array; isCsv: boolean }) {
    const reply = FakeWorker.reply?.(bytes, isCsv) ?? parseRows(bytes, isCsv)
    queueMicrotask(() => this.onmessage?.({ data: reply } as MessageEvent<ParsedRows>))
  }

  terminate() {
    this.terminated = true
  }
}

const known = (cell: string) => ['nom', 'cognoms', 'email', 'correu', 'name', 'surname'].includes(cell.toLowerCase())

const utf16le = (text: string) => new Uint8Array(Buffer.from(text, 'utf16le'))
const utf16be = (text: string) => new Uint8Array(Buffer.from(text, 'utf16le').swap16())

// "Núria;Peña" as Excel on Windows saves it
const windows1252 = new Uint8Array([0x4e, 0xfa, 0x72, 0x69, 0x61, 0x3b, 0x50, 0x65, 0xf1, 0x61])

describe('decodeText', () => {
  it('reads UTF-8 and drops its BOM', () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('Núria;Peña')])
    expect(decodeText(bytes)).toEqual({ text: 'Núria;Peña', encoding: 'utf-8' })
  })

  it('falls back to Windows-1252 when UTF-8 leaves broken characters', () => {
    expect(decodeText(windows1252)).toEqual({ text: 'Núria;Peña', encoding: 'windows-1252' })
  })

  it('reads UTF-16 by its byte order mark, little and big endian', () => {
    const little = new Uint8Array([0xff, 0xfe, ...utf16le('Núria;Peña')])
    const big = new Uint8Array([0xfe, 0xff, ...utf16be('Núria;Peña')])
    expect(decodeText(little)).toEqual({ text: 'Núria;Peña', encoding: 'utf-16' })
    expect(decodeText(big)).toEqual({ text: 'Núria;Peña', encoding: 'utf-16' })
  })

  it('keeps UTF-8 accents when a single byte is broken', () => {
    const bytes = new Uint8Array([...new TextEncoder().encode('Núria;Peña;Jos'), 0xe9, 0x3b, 0x61])
    expect(decodeText(bytes)).toEqual({ text: 'Núria;Peña;Jos\ufffd;a', encoding: 'utf-8' })
  })

  it('reads a file with a UTF-8 BOM as UTF-8 even when it has an invalid byte', () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('Núria;Jos'), 0xe9])
    expect(decodeText(bytes)).toEqual({ text: 'Núria;Jos\ufffd', encoding: 'utf-8' })
  })

  it('keeps UTF-8 when it has as many accents as broken bytes', () => {
    const bytes = new Uint8Array([...new TextEncoder().encode('Núria;Jos'), 0xe9, 0x3b, 0x61])
    expect(decodeText(bytes)).toEqual({ text: 'Núria;Jos\ufffd;a', encoding: 'utf-8' })
  })

  it('keeps UTF-8 when its replacement characters are in the file or come from one malformed sequence', () => {
    // A stored U+FFFD is valid UTF-8, and a CESU-8 emoji (ED A0 BD ED B8 80) is one bad spot, not six
    const stored = new Uint8Array([...new TextEncoder().encode('Jos\ufffd;Mar\ufffda;Peña;'), 0xe9])
    const cesu = new Uint8Array([...new TextEncoder().encode('Peña;'), 0xed, 0xa0, 0xbd, 0xed, 0xb8, 0x80])
    expect(decodeText(stored)).toEqual({ text: 'Jos\ufffd;Mar\ufffda;Peña;\ufffd', encoding: 'utf-8' })
    expect(decodeText(cesu).encoding).toBe('utf-8')
  })

  it('reads Windows-1252 when a byte pair in it happens to be valid UTF-8', () => {
    // "Í" (0xcd) before a non-breaking space (0xa0) is also the UTF-8 encoding of U+0360
    const bytes = new Uint8Array([
      0x4a, 0x6f, 0x73, 0xe9, 0x3b, 0x4d, 0x41, 0x52, 0xcd, 0xa0, 0x3b, 0x52, 0x61, 0x6d, 0xf3, 0x6e,
    ])
    expect(decodeText(bytes)).toEqual({ text: 'José;MARÍ\u00a0;Ramón', encoding: 'windows-1252' })
  })
})

describe('parseRows', () => {
  // The Windows-1252 bytes of the characters below that differ from Latin-1
  const windows1252Bytes = (text: string) =>
    Uint8Array.from(text, (char) => ({ Š: 0x8a, '’': 0x92 })[char] ?? char.charCodeAt(0))
  const names = ['Núria Pérez', 'Šárka', 'O’Neill', 'Françoise']
  const rows = [['name', 'email'], ...names.map((name, i) => [name, `member${i}@example.org`])]
  const csv = (separator: string) => rows.map((row) => row.join(separator)).join('\r\n') + '\r\n'

  it.each([
    ['UTF-8 CSV', () => new TextEncoder().encode(csv(','))],
    ['UTF-8 CSV with a BOM', () => new TextEncoder().encode(`\ufeff${csv(';')}`)],
    ['Windows-1252 CSV', () => windows1252Bytes(csv(';'))],
    ['UTF-16LE text with tabs', () => utf16le(`\ufeff${csv('\t')}`)],
    ['UTF-16BE text with commas', () => utf16be(`\ufeff${csv(',')}`)],
  ])('reads accented names and keeps each cell in its column from %s', (_, bytes) => {
    expect(parseRows(bytes(), true)).toMatchObject({ ok: true, rows })
  })

  it('reads accented names and keeps each cell in its column from XLSX', () => {
    const book = utils.book_new()
    utils.book_append_sheet(book, utils.aoa_to_sheet(rows))
    const bytes = new Uint8Array(write(book, { type: 'array', bookType: 'xlsx' }))
    expect(parseRows(bytes, false)).toMatchObject({ ok: true, rows })
  })
})

describe('sniffDelimiter', () => {
  it('finds semicolons, commas and tabs', () => {
    expect(sniffDelimiter('Nom;Cognoms;Correu\nAnna;Vila;anna@x.org\n')).toBe(';')
    expect(sniffDelimiter('name,surname,email\nAnna,Vila,anna@x.org\n')).toBe(',')
    expect(sniffDelimiter('name\tsurname\temail\nAnna\tVila\tanna@x.org\n')).toBe('\t')
  })

  it('prefers the delimiter that splits every line the same way', () => {
    // Commas inside an address on one line only
    const text = 'Nom;Adreça;Quota\nAnna;Carrer Gran, 3;10,50\nPere;Major 1;12\nLaia;Pl. Nova, 2, 1r;8\n'
    expect(sniffDelimiter(text)).toBe(';')
  })

  it('ignores delimiters inside quotes', () => {
    expect(sniffDelimiter('"Vila, Anna";anna@x.org\n"Serra, Jordi";jordi@x.org\n')).toBe(';')
  })
})

describe('parseDelimited', () => {
  it('handles quotes, doubled quotes, line breaks in quotes and CRLF', () => {
    const text = 'name;notes\r\n"Vila; Anna";"said ""hi""\nthen left"\r\nPere;\r\n'
    expect(parseDelimited(text, ';')).toEqual([
      ['name', 'notes'],
      ['Vila; Anna', 'said "hi"\nthen left'],
      ['Pere', ''],
    ])
  })

  it('keeps blank lines so row numbers hold', () => {
    expect(parseDelimited('a,b\n\nc,d', ',')).toEqual([['a', 'b'], [''], ['c', 'd']])
  })
})

describe('findHeaderRow', () => {
  it('skips a title and blank rows above the headers', () => {
    const rows = [['Llistat de socis 2026'], [''], ['Nom', 'Cognoms', 'Correu'], ['Anna', 'Vila', 'anna@x.org']]
    expect(findHeaderRow(rows, known)).toBe(2)
  })

  it('takes two header-looking cells when none are known', () => {
    const rows = [['Club Esportiu'], ['Quota', 'Equip'], ['10', 'A']]
    expect(findHeaderRow(rows)).toBe(1)
  })

  it('only looks at the first rows', () => {
    const rows = [...Array.from({ length: 12 }, (_, i) => [`Title ${i}`]), ['Nom', 'Cognoms']]
    expect(findHeaderRow(rows, known)).toBe(0)
  })
})

describe('normaliseDate', () => {
  const today = new Date(2026, 9, 2)

  it('turns day-first dates into YYYY-MM-DD', () => {
    expect(normaliseDate('31/12/1990', today)).toEqual({ date: '1990-12-31', dayFirst: true })
    expect(normaliseDate('1.2.1985', today)).toEqual({ date: '1985-02-01', dayFirst: true })
    expect(normaliseDate('01-02-1985', today)).toEqual({ date: '1985-02-01', dayFirst: true })
  })

  it('puts two-digit years in the past', () => {
    expect(normaliseDate('5/3/85', today)?.date).toBe('1985-03-05')
    expect(normaliseDate('5/3/12', today)?.date).toBe('2012-03-05')
  })

  it('reads a second part above 12 as the day', () => {
    expect(normaliseDate('12/31/1990', today)?.date).toBe('1990-12-31')
  })

  it('pads year-first dates and leaves anything else alone', () => {
    expect(normaliseDate('1990-1-5', today)).toEqual({ date: '1990-01-05', dayFirst: false })
    expect(normaliseDate('31/02/1990', today)).toBeNull()
    expect(normaliseDate('soon', today)).toBeNull()
  })

  it('reads the first part as the month in a month-first file', () => {
    expect(normaliseDate('03/11/1987', today, 'mdy')).toEqual({ date: '1987-03-11', dayFirst: false })
    expect(normaliseDate('12/31/1990', today, 'mdy')).toEqual({ date: '1990-12-31', dayFirst: false })
    expect(normaliseDate('03/11/1987', today, 'dmy')).toEqual({ date: '1987-11-03', dayFirst: true })
  })

  it('still swaps a part above 12 into the day in a month-first file', () => {
    expect(normaliseDate('31/12/1990', today, 'mdy')?.date).toBe('1990-12-31')
  })

  it('is not day-first when a day-first file is swapped into a month-first date', () => {
    expect(normaliseDate('12/31/1990', today, 'dmy')).toEqual({ date: '1990-12-31', dayFirst: false })
  })

  it('is day-first when a month-first file is swapped into a day-first date', () => {
    expect(normaliseDate('31/12/1990', today, 'mdy')).toEqual({ date: '1990-12-31', dayFirst: true })
  })
})

describe('detectDateOrder', () => {
  const today = new Date(2026, 9, 2)

  it('stays day-first when the dates cannot tell the order apart', () => {
    expect(detectDateOrder(['03/11/1987', '05/04/1990', '01/02/1985'], today)).toBe('dmy')
  })

  it('reads month-first when more dates only fit that way', () => {
    expect(detectDateOrder(['12/31/1990', '03/11/1987', '02/28/2000'], today)).toBe('mdy')
  })

  it('keeps day-first for a file whose dates only fit that way', () => {
    expect(detectDateOrder(['31/12/1990', '28/02/2000', '01/11/1987'], today)).toBe('dmy')
  })

  it('ignores blank cells and values that are not day-first dates', () => {
    expect(detectDateOrder(['', ' ', '1990-12-31', 'soon', '12/31/1990'], today)).toBe('mdy')
  })

  it('counts only the first 200 values', () => {
    const values = [
      ...Array.from({ length: 200 }, () => '31/12/1990'),
      ...Array.from({ length: 300 }, () => '12/31/1990'),
    ]
    expect(detectDateOrder(values, today)).toBe('dmy')
  })
})

describe('dateOrderDoubt', () => {
  const today = new Date(2026, 9, 2)

  it('doubts a file whose dates read the same either way round', () => {
    expect(dateOrderDoubt(['03/11/1987', '05/04/1990', '01/02/1985'], today)).toBe(true)
  })

  it('does not doubt a file with one date only one order reads', () => {
    expect(dateOrderDoubt(['03/11/1987', '25/12/1990'], today)).toBe(false)
  })

  it('does not doubt a file with no day-first dates', () => {
    expect(dateOrderDoubt(['1990-12-31', '1987-11-03', ''], today)).toBe(false)
  })
})

describe('buildTable', () => {
  it('trims cells, keeps leading zeros and records what it fixed', () => {
    const table = buildTable(
      [
        ['Socis 2026'],
        [],
        ['Nom', ' Correu ', 'Núm. soci'],
        ['Anna ', 'anna@x.org', '00123'],
        [''],
        ['Pere', '', '45'],
      ],
      { isKnownHeader: known }
    )

    expect(table.header).toEqual(['Nom', 'Correu', 'Núm. soci'])
    expect(table.rows).toEqual([
      ['Anna', 'anna@x.org', '00123'],
      ['Pere', '', '45'],
    ])
    expect(table.rowNumbers).toEqual([4, 6])
    expect(table.headerRowNumber).toBe(3)
    expect(table.fixes).toEqual([
      { kind: 'title_rows', count: 1 },
      { kind: 'trimmed', count: 2 },
      { kind: 'leading_zeros', count: 1 },
    ])
  })

  it('names data columns without a header and drops empty ones', () => {
    const table = buildTable([
      ['Nom', '', '', 'Correu'],
      ['Anna', '', 'x', 'anna@x.org'],
    ])
    expect(table.header).toEqual(['Nom', 'Column C', 'Correu'])
    expect(table.rows).toEqual([['Anna', 'x', 'anna@x.org']])
    expect(table.fixes).toEqual([])
  })

  it('refuses a file with no data under the header', () => {
    expect(() => buildTable([['Nom', 'Correu']])).toThrow('Spreadsheet has no data.')
  })

  it('takes the header row it is given instead of the one it finds', () => {
    const rawRows = [['Llistat de socis'], ['Nom', 'Correu'], ['Anna', 'anna@x.org'], ['Pere', 'pere@x.org']]
    const table = buildTable(rawRows, { isKnownHeader: known, headerIndex: 2 }, 5)

    expect(table.header).toEqual(['Anna', 'anna@x.org'])
    expect(table.rows).toEqual([['Pere', 'pere@x.org']])
    expect(table.headerRowNumber).toBe(7)
    expect(table.autoHeaderRowNumber).toBe(6)
    expect(table.rowNumbers).toEqual([8])
  })

  it('keeps every row as the grid, trimmed, so the header can change later', () => {
    const table = buildTable([[' Socis '], [], ['Nom', 'Correu'], [' Anna', 'anna@x.org']], { isKnownHeader: known })

    expect(table.grid).toEqual([['Socis'], [], ['Nom', 'Correu'], ['Anna', 'anna@x.org']])
    expect(table.gridFirstRowNumber).toBe(1)
  })
})

describe('retable', () => {
  const rawRows = [['Socis 2026'], ['Nom', 'Correu', 'Quota'], ['Anna', 'anna@x.org', '10'], ['Pere', '', '20']]

  it('rebuilds the table with another header row and keeps the auto-detected one', () => {
    const table: Table = { fileName: 'socis.csv', ...buildTable(rawRows, { isKnownHeader: known }, 4) }
    const retabled = retable(table, 6)

    expect(retabled.header).toEqual(['Anna', 'anna@x.org', '10'])
    expect(retabled.rows).toEqual([['Pere', '', '20']])
    expect(retabled.rowNumbers).toEqual([7])
    expect(retabled.headerRowNumber).toBe(6)
    expect(retabled.autoHeaderRowNumber).toBe(5)
    expect(retabled.grid).toEqual(table.grid)
  })

  it('puts back the header row the file had when given it again', () => {
    const table: Table = { fileName: 'socis.csv', ...buildTable(rawRows, { isKnownHeader: known }, 4) }
    const again = retable(retable(table, 6), 5)

    expect(again.header).toEqual(['Nom', 'Correu', 'Quota'])
    expect(again.rowNumbers).toEqual([6, 7])
    expect(again.fixes).toEqual(table.fixes)
  })

  it('keeps the fixes made while reading and counts the title rows again', () => {
    const table = { ...buildTable(rawRows, { isKnownHeader: known }, 1), fileName: 'socis.csv' }
    const read = {
      ...table,
      fixes: [{ kind: 'encoding' as const }, { kind: 'trimmed' as const, count: 3 }, ...table.fixes],
    }
    const retabled = retable(read, 3)

    expect(retabled.fileName).toBe('socis.csv')
    expect(retabled.fixes).toEqual([
      { kind: 'encoding' },
      { kind: 'title_rows', count: 2 },
      { kind: 'trimmed', count: 3 },
    ])
  })

  it('refuses a header row with no data under it', () => {
    const table: Table = { fileName: 'socis.csv', ...buildTable(rawRows, { isKnownHeader: known }, 4) }
    expect(() => retable(table, 7)).toThrow('Spreadsheet has no data.')
  })
})

describe('columnLetter', () => {
  it('names columns the way spreadsheets do', () => {
    expect([0, 25, 26, 701, 702].map(columnLetter)).toEqual(['A', 'Z', 'AA', 'ZZ', 'AAA'])
  })
})

describe('readTable', () => {
  it('reads a Windows-1252 semicolon CSV with a title row', async () => {
    const title = new TextEncoder().encode('Llistat de socis\r\nNom;Cognoms\r\n')
    const file = new File([title, windows1252, new Uint8Array([0x0d, 0x0a])], 'socis.csv', { type: 'text/csv' })

    const table = await readTable(file, { isKnownHeader: known })

    expect(table.fileName).toBe('socis.csv')
    expect(table.header).toEqual(['Nom', 'Cognoms'])
    expect(table.rows).toEqual([['Núria', 'Peña']])
    expect(table.rowNumbers).toEqual([3])
    expect(table.fixes).toEqual([{ kind: 'encoding' }, { kind: 'title_rows', count: 1 }])
  })

  it('reads an XLSX with dates as YYYY-MM-DD and long numbers in full', async () => {
    const sheet = utils.aoa_to_sheet([
      ['Name', 'Phone', 'Birth date', 'Member'],
      ['Anna', 34612345678, new Date(Date.UTC(1990, 11, 31)), '00123'],
    ])
    const book = utils.book_new()
    utils.book_append_sheet(book, sheet, 'Members')
    const bytes = write(book, { type: 'array', bookType: 'xlsx' })
    const file = new File([bytes], 'members.xlsx')

    const table = await readTable(file, { isKnownHeader: known })

    expect(table.header).toEqual(['Name', 'Phone', 'Birth date', 'Member'])
    expect(table.rows).toEqual([['Anna', '34612345678', '1990-12-31', '00123']])
  })

  it('reads a sheet by its cells, not by the size the file claims for it', async () => {
    const sheet = utils.aoa_to_sheet([
      ['Name', 'Surname'],
      ['Anna', 'Vila'],
    ])
    const book = utils.book_new()
    utils.book_append_sheet(book, sheet, 'Members')
    // A tiny file whose sheet claims every row and column Excel has: read as claimed, 17 billion cells
    const zip = CFB.read(new Uint8Array(write(book, { type: 'array', bookType: 'xlsx' })), { type: 'buffer' })
    const path = zip.FullPaths.find((name: string) => name.endsWith('worksheets/sheet1.xml'))
    const xml = new TextDecoder()
      .decode(CFB.find(zip, path).content)
      .replace(/<dimension ref="[^"]*"/, '<dimension ref="A1:XFD1048576"')
    CFB.utils.cfb_add(zip, path, new TextEncoder().encode(xml))
    const file = new File([CFB.write(zip, { fileType: 'zip', type: 'array' })], 'members.xlsx')

    const table = await readTable(file, { isKnownHeader: known })

    expect(table.header).toEqual(['Name', 'Surname'])
    expect(table.rows).toEqual([['Anna', 'Vila']])
  })

  it('refuses a file over the size limit before reading it', async () => {
    const file = new File(['Name\nAnna\n'], 'members.csv', { type: 'text/csv' })
    Object.defineProperty(file, 'size', { value: MAX_FILE_BYTES + 1 })

    await expect(readTable(file, { isKnownHeader: known })).rejects.toEqual(new ErrorFileTooBig('bytes'))
  })
})

describe('readTable in a worker', () => {
  beforeEach(() => {
    FakeWorker.instances = []
    FakeWorker.reply = null
    vi.stubGlobal('Worker', FakeWorker)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('parses the file in a module worker and builds the same table', async () => {
    const file = new File(['Nom;Cognoms\nNúria;Peña\n'], 'socis.csv', { type: 'text/csv' })

    const table = await readTable(file, { isKnownHeader: known })

    expect(FakeWorker.instances).toHaveLength(1)
    expect(FakeWorker.instances[0].options).toEqual({ type: 'module' })
    expect(FakeWorker.instances[0].terminated).toBe(true)
    expect(table.header).toEqual(['Nom', 'Cognoms'])
    expect(table.rows).toEqual([['Núria', 'Peña']])
  })

  it('refuses a file the worker reports as over the row limit', async () => {
    FakeWorker.reply = () => ({ ok: false, message: 'over the rows limit', tooBig: 'rows' })
    const file = new File(['Name\nAnna\n'], 'members.csv', { type: 'text/csv' })

    await expect(readTable(file, { isKnownHeader: known })).rejects.toEqual(new ErrorFileTooBig('rows'))
  })

  it('parses in-thread when the worker fails to load', async () => {
    vi.spyOn(FakeWorker.prototype, 'postMessage').mockImplementation(function (this: FakeWorker) {
      queueMicrotask(() => this.onerror?.({ preventDefault: () => {} } as ErrorEvent))
    })
    const file = new File(['Name;Surname\nAnna;Vila\n'], 'members.csv', { type: 'text/csv' })

    const table = await readTable(file, { isKnownHeader: known })

    expect(table.rows).toEqual([['Anna', 'Vila']])
  })

  it('rejects when the worker fails and the in-thread parse throws too', async () => {
    vi.spyOn(FakeWorker.prototype, 'postMessage').mockImplementation(function (this: FakeWorker) {
      queueMicrotask(() => this.onerror?.({ preventDefault: () => {} } as ErrorEvent))
    })
    // Zip signature, then nothing: a corrupt workbook the parser cannot open
    const file = new File([new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00])], 'members.xlsx')

    await expect(readTable(file, { isKnownHeader: known })).rejects.toThrow()
  })
})
