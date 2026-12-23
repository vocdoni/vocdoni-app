import type { Table } from '~components/Spreadsheet/readTable'
import { autoMatch } from './autoMatch'
import { canSkipMatch, detectNameOrder, emailDoubt, everyValueHasComma, splitFullName } from './columns'

const table = (header: string[] = [], rows: string[][] = [], fixes: Table['fixes'] = []) => ({ header, rows, fixes })

describe('splitFullName', () => {
  it('reads the last one or two words as the surname', () => {
    expect(splitFullName('Joan Garcia', 'name-first')).toEqual({ name: 'Joan', surname: 'Garcia' })
    expect(splitFullName('Joan Maria Garcia Lopez', 'name-first')).toEqual({
      name: 'Joan Maria',
      surname: 'Garcia Lopez',
    })
  })

  it('reads the first one or two words as the surname when surname-first', () => {
    expect(splitFullName('Garcia Joan', 'surname-first')).toEqual({ name: 'Joan', surname: 'Garcia' })
    expect(splitFullName('Garcia Lopez Joan Maria', 'surname-first')).toEqual({
      name: 'Joan Maria',
      surname: 'Garcia Lopez',
    })
  })

  it('splits at a comma as "Last, First", whichever the order', () => {
    expect(splitFullName('Garcia Lopez, Joan', 'surname-first')).toEqual({ name: 'Joan', surname: 'Garcia Lopez' })
    expect(splitFullName('Puig, Anna', 'name-first')).toEqual({ name: 'Anna', surname: 'Puig' })
  })

  it('keeps particles with the word after them', () => {
    expect(splitFullName('Ana de la Fuente', 'name-first')).toEqual({ name: 'Ana', surname: 'de la Fuente' })
    expect(splitFullName('Ana de la Fuente Ruiz', 'name-first')).toEqual({ name: 'Ana', surname: 'de la Fuente Ruiz' })
    expect(splitFullName('Josep Puig i Cadafalch', 'name-first')).toEqual({
      name: 'Josep',
      surname: 'Puig i Cadafalch',
    })
    expect(splitFullName('DE LA FUENTE Ana', 'surname-first')).toEqual({ name: 'Ana', surname: 'DE LA FUENTE' })
  })

  it('keeps a name that starts with a particle as the name', () => {
    expect(splitFullName('Van Morrison', 'name-first')).toEqual({ name: 'Van', surname: 'Morrison' })
    expect(splitFullName('Del Shannon', 'name-first')).toEqual({ name: 'Del', surname: 'Shannon' })
    expect(splitFullName('Van Morrison', 'surname-first')).toEqual({ name: 'Morrison', surname: 'Van' })
  })

  it('splits a surname alone, "de la Fuente", as the name "de" and the surname "la Fuente"', () => {
    expect(splitFullName('de la Fuente', 'name-first')).toEqual({ name: 'de', surname: 'la Fuente' })
  })

  it('keeps a second name after María with the first name', () => {
    expect(splitFullName('María del Carmen Ruiz', 'name-first')).toEqual({ name: 'María del Carmen', surname: 'Ruiz' })
    expect(splitFullName('Maria Pilar Puig', 'name-first')).toEqual({ name: 'Maria Pilar', surname: 'Puig' })
    expect(splitFullName('Mª Dolores Ruiz', 'name-first')).toEqual({ name: 'Mª Dolores', surname: 'Ruiz' })
  })

  it('keeps the Catalan particles and second name after María', () => {
    expect(splitFullName('Maria dels Àngels Puig', 'name-first')).toEqual({
      name: 'Maria dels Àngels',
      surname: 'Puig',
    })
    expect(splitFullName('Anna les Corts Roca', 'name-first')).toEqual({ name: 'Anna', surname: 'les Corts Roca' })
  })

  it('keeps a particle that ends the name on its own', () => {
    expect(splitFullName('Ana de', 'name-first')).toEqual({ name: 'Ana', surname: 'de' })
  })

  it('takes a single word as the name', () => {
    expect(splitFullName('Joan', 'name-first')).toEqual({ name: 'Joan', surname: '' })
    expect(splitFullName('Joan', 'surname-first')).toEqual({ name: 'Joan', surname: '' })
  })

  it('collapses spaces and handles an empty value', () => {
    expect(splitFullName('  Joan   Garcia ', 'name-first')).toEqual({ name: 'Joan', surname: 'Garcia' })
    expect(splitFullName('   ', 'name-first')).toEqual({ name: '', surname: '' })
  })
})

describe('detectNameOrder', () => {
  it('reads surname-first when at least 60% of the values have a comma', () => {
    expect(detectNameOrder(['Garcia, Joan', 'Puig, Anna', 'Roca Maria'])).toBe('surname-first')
  })

  it('reads name-first below that, and for no values', () => {
    expect(detectNameOrder(['Joan Garcia', 'Anna, Puig', 'Maria Roca'])).toBe('name-first')
    expect(detectNameOrder(['', '  '])).toBe('name-first')
  })
})

describe('emailDoubt', () => {
  it('doubts a column where under half of the values are emails', () => {
    expect(emailDoubt(['Joan', 'Anna', 'joan@example.com'])).toBe(true)
  })

  it('does not doubt a column of emails, ignoring blanks', () => {
    expect(emailDoubt(['joan@example.com', '', 'anna@example.com'])).toBe(false)
  })

  it('only looks at the first 40 values', () => {
    const values = [...Array(40).fill('joan@example.com'), ...Array(40).fill('no')]
    expect(emailDoubt(values)).toBe(false)
  })

  it('does not doubt an empty column', () => {
    expect(emailDoubt(['', ' '])).toBe(false)
  })
})

describe('canSkipMatch', () => {
  const members = [
    ['Anna', 'Puig', 'anna@x.org', '00123'],
    ['Joan', 'Roca', 'joan@x.org', '00124'],
  ]
  const matched = (headers: string[], labels?: Parameters<typeof autoMatch>[1]) => autoMatch(headers, labels)
  const table = (header: string[], rows: string[][], fixes: Table['fixes'] = []) => ({ header, rows, fixes })

  it('skips when every column is known and has a name', () => {
    const headers = ['name', 'surname', 'email', 'memberNumber']
    expect(canSkipMatch(matched(headers), table(headers, members))).toBe(true)
    expect(
      canSkipMatch(
        { targets: ['extra', 'surname'], exact: [false, true] },
        table(['Notes', 'Cognoms'], [['x', 'Puig']])
      )
    ).toBe(true)
  })

  it('does not skip with a column left out', () => {
    expect(canSkipMatch(matched(['Nom', 'Nota']), table(['Nom', 'Nota'], [['Anna', 'x']]))).toBe(false)
  })

  it('does not skip with a full-name column', () => {
    expect(canSkipMatch(matched(['Nom complet', 'Correu']), table(['Nom complet', 'Correu'], members))).toBe(false)
  })

  it('does not skip without a name or surname column', () => {
    expect(canSkipMatch(matched(['Correu', 'Telèfon']), table(['Correu', 'Telèfon'], members))).toBe(false)
  })

  it('does not skip when the encoding was fixed', () => {
    const headers = ['name', 'surname', 'email', 'memberNumber']
    expect(canSkipMatch(matched(headers), table(headers, members, [{ kind: 'encoding' }]))).toBe(false)
  })

  it('does not skip a birth date column whose order is a guess', () => {
    const headers = ['Nom', 'Naixement']
    const dates = table(headers, [
      ['Anna', '03/11/1987'],
      ['Joan', '05/04/1990'],
    ])
    expect(canSkipMatch(matched(headers), dates)).toBe(false)
  })

  it('does not skip an email column whose values are not emails', () => {
    const headers = ['Nom', 'Correu']
    expect(
      canSkipMatch(
        matched(headers),
        table(headers, [
          ['Anna', 'Puig'],
          ['Joan', 'Roca'],
        ])
      )
    ).toBe(false)
  })

  it('does not skip a column matched only by part of its header', () => {
    const headers = ['Nom', 'Email del tutor']
    expect(canSkipMatch(matched(headers), table(headers, members))).toBe(false)
  })

  it('skips a column matched by its field label in the file language', () => {
    const headers = ['Nom', 'Palavra-passe']
    const labels = { password: 'Palavra-passe' }
    expect(canSkipMatch(matched(headers, labels), table(headers, [['Anna', 'segredo1']]))).toBe(true)
  })
})

describe('everyValueHasComma', () => {
  it('ignores blank cells and needs at least one filled value', () => {
    expect(everyValueHasComma(['', '  '])).toBe(false)
    expect(everyValueHasComma(['Garcia, Joan', '  ', ''])).toBe(true)
    expect(everyValueHasComma(['Garcia, Joan', 'Anna Puig'])).toBe(false)
  })
})
