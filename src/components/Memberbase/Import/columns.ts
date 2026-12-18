import type { Table } from '~components/Spreadsheet/readTable'
import type { ColumnTarget } from './autoMatch'
import { isValidEmail } from './detectIssues'

/** Which word of a full name comes first */
export type NameOrder = 'name-first' | 'surname-first'

/**
 * Splits a full name into name and surname. A comma splits the sides, read in the given order; without
 * one, a single word is the name and the last (or first, surname-first) one or two words are the surname.
 */
export const splitFullName = (value: string, order: NameOrder): { name: string; surname: string } => {
  const text = value.replace(/\s+/g, ' ').trim()
  if (!text) return { name: '', surname: '' }

  const comma = text.indexOf(',')
  if (comma >= 0) {
    const before = text.slice(0, comma).trim()
    const after = text.slice(comma + 1).trim()
    return order === 'name-first' ? { name: before, surname: after } : { name: after, surname: before }
  }

  const words = text.split(' ')
  if (words.length === 1) return { name: words[0], surname: '' }
  const count = words.length >= 3 ? 2 : 1
  if (order === 'name-first') {
    return { name: words.slice(0, -count).join(' '), surname: words.slice(-count).join(' ') }
  }
  return { name: words.slice(count).join(' '), surname: words.slice(0, count).join(' ') }
}

/** Most of the values carry a comma, so the comma is what splits a full name. */
export const mostlyCommas = (values: string[]): boolean => {
  const filled = values.map((value) => value.trim()).filter(Boolean)
  const withComma = filled.filter((value) => value.includes(',')).length
  return filled.length > 0 && withComma >= filled.length * 0.6
}

/** Surname-first when most values carry a comma, name-first otherwise. */
export const detectNameOrder = (values: string[]): NameOrder => (mostlyCommas(values) ? 'surname-first' : 'name-first')

/** Most of the first values aren't emails, so this column may hold something else. */
export const emailDoubt = (values: string[]): boolean => {
  const sample = values
    .map((value) => value.trim())
    .filter(Boolean)
    .slice(0, 40)
  const valid = sample.filter((value) => isValidEmail(value)).length
  return valid < sample.length / 2
}

/**
 * Every column is known and there is no encoding fix, so the columns step adds nothing. The encoding
 * fix stays visible there, as the admin should see the file was read differently.
 */
export const canSkipMatch = (targets: ColumnTarget[], table: Pick<Table, 'fixes'>): boolean =>
  !targets.some((target) => target === 'skip' || target === 'fullName') &&
  (targets.includes('name') || targets.includes('surname')) &&
  !table.fixes.some((fix) => fix.kind === 'encoding')
