import { csvDialect, toCsv } from './csv'

describe('toCsv', () => {
  it('joins cells and rows, with a byte order mark and a final line break', () => {
    expect(
      toCsv([
        ['Question', 'Votes'],
        ['Budget', 12],
      ])
    ).toBe('\uFEFFQuestion,Votes\r\nBudget,12\r\n')
  })

  it('quotes cells with commas, quotes or line breaks', () => {
    expect(toCsv([['Yes, please', 'the "new" seat', 'two\nlines']])).toBe(
      '\uFEFF"Yes, please","the ""new"" seat","two\nlines"\r\n'
    )
  })

  it('keeps a cell that looks like a formula as text', () => {
    expect(toCsv([['=SUM(A1)', '-1 seat', '@home']])).toBe("\uFEFF'=SUM(A1),'-1 seat,'@home\r\n")
  })

  it('keeps a cell that starts with a plus, a tab or a return as text', () => {
    for (const value of ['+1+1', '\t=1', '\r=1']) expect(toCsv([[value]])).toMatch(/^\uFEFF"?'/)
  })

  it('writes semicolons and decimal commas for a language whose spreadsheets expect them', () => {
    expect(csvDialect('ca')).toEqual({ delimiter: ';', decimal: ',' })
    expect(csvDialect('de')).toEqual({ delimiter: ';', decimal: ',' })
    expect(csvDialect('en')).toEqual({ delimiter: ',', decimal: '.' })
    expect(
      toCsv(
        [
          ['Opció', 'Percentatge'],
          ['Sí; potser', 62.5],
        ],
        csvDialect('ca')
      )
    ).toBe('\uFEFFOpció;Percentatge\r\n"Sí; potser";62,5\r\n')
  })
})
