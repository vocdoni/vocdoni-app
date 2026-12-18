import type { Table } from '~components/Spreadsheet/readTable'
import { canSkipMatch, detectNameOrder, emailDoubt, splitFullName } from './columns'

const table = (fixes: Table['fixes'] = []) => ({ fixes })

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

  it('splits at a comma, whichever the order', () => {
    expect(splitFullName('Garcia Lopez, Joan', 'surname-first')).toEqual({ name: 'Joan', surname: 'Garcia Lopez' })
    expect(splitFullName('Joan, Garcia', 'name-first')).toEqual({ name: 'Joan', surname: 'Garcia' })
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
  it('skips when every column is known and has a name', () => {
    expect(canSkipMatch(['name', 'surname', 'email'], table())).toBe(true)
    expect(canSkipMatch(['extra', 'surname'], table())).toBe(true)
  })

  it('does not skip with a column left out', () => {
    expect(canSkipMatch(['name', 'skip'], table())).toBe(false)
  })

  it('does not skip with a full-name column', () => {
    expect(canSkipMatch(['fullName', 'email'], table())).toBe(false)
  })

  it('does not skip without a name or surname column', () => {
    expect(canSkipMatch(['email', 'phone'], table())).toBe(false)
  })

  it('does not skip when the encoding was fixed, but does for other fixes', () => {
    expect(canSkipMatch(['name'], table([{ kind: 'encoding' }]))).toBe(false)
    expect(canSkipMatch(['name'], table([{ kind: 'trimmed', count: 3 }]))).toBe(true)
  })
})
