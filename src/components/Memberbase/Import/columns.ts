import { dateOrderDoubt, type Table } from '~components/Spreadsheet/readTable'
import type { ColumnTarget, MatchResult } from './autoMatch'
import { isValidEmail } from './detectIssues'

/** Which word of a full name comes first */
export type NameOrder = 'name-first' | 'surname-first'

/** Words that belong with the word after them: "de la Fuente" is one surname */
const PARTICLES = new Set([
  'de',
  'del',
  'la',
  'las',
  'los',
  'dels',
  'les',
  'da',
  'das',
  'do',
  'dos',
  'di',
  'du',
  'van',
  'von',
  'der',
  'den',
  'i',
  'y',
  'e',
])

/** Second names that follow "María" ("María del Carmen"), which belong to the first name */
const MARIA_SECOND_NAMES = new Set([
  'carmen',
  'carme',
  'pilar',
  'mar',
  'rosario',
  'roser',
  'angeles',
  'angels',
  'mercedes',
  'dolores',
  'rocio',
  'valle',
  'lourdes',
])

/** A word without accents or case, to compare it with the lists above */
const fold = (word: string) =>
  word
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

const isParticle = (word: string) => PARTICLES.has(fold(word))

/** The words of a name, a run of particles glued to the word after it: "Ana", "de la Fuente" */
const nameUnits = (words: string[]): string[] => {
  const units: string[] = []
  let particles: string[] = []
  for (const word of words) {
    if (isParticle(word)) {
      particles.push(word)
    } else {
      units.push([...particles, word].join(' '))
      particles = []
    }
  }
  // A particle that ends the name has no word after it: it stays on its own
  units.push(...particles)
  return units
}

/**
 * Splits a full name into name and surname. A comma always reads "Last, First". Without one, a single word
 * is the name, and the last (or first, surname-first) units are the surname, a unit being a word with the
 * particles before it. A name-first first word is always the name, even a particle ("Van Morrison").
 */
export const splitFullName = (value: string, order: NameOrder): { name: string; surname: string } => {
  const text = value.replace(/\s+/g, ' ').trim()
  if (!text) return { name: '', surname: '' }

  const comma = text.indexOf(',')
  if (comma >= 0) {
    const before = text.slice(0, comma).trim()
    const after = text.slice(comma + 1).trim()
    return { name: after, surname: before }
  }

  const words = text.split(' ')
  if (words.length === 1) return { name: words[0], surname: '' }
  let units = order === 'name-first' ? [words[0], ...nameUnits(words.slice(1))] : nameUnits(words)
  // A single unit ("Van Morrison" surname-first) would leave no name: the last word is the name
  if (units.length === 1) units = [words.slice(0, -1).join(' '), words[words.length - 1]]
  // "María del Carmen Ruiz": the second name is part of the first name, not a surname
  const [first, second] = units
  const mariaName =
    order === 'name-first' &&
    units.length === 3 &&
    ['maria', 'mª'].includes(fold(first)) &&
    second
      .split(' ')
      .filter((word) => !isParticle(word))
      .every((word) => MARIA_SECOND_NAMES.has(fold(word)))
  if (mariaName) units = [`${first} ${second}`, units[2]]

  const count = units.length >= 3 ? 2 : 1
  if (order === 'name-first') {
    return { name: units.slice(0, -count).join(' '), surname: units.slice(-count).join(' ') }
  }
  return { name: units.slice(count).join(' '), surname: units.slice(0, count).join(' ') }
}

/** Most of the values carry a comma, so the comma is what splits a full name. */
export const mostlyCommas = (values: string[]): boolean => {
  const filled = values.map((value) => value.trim()).filter(Boolean)
  const withComma = filled.filter((value) => value.includes(',')).length
  return filled.length > 0 && withComma >= filled.length * 0.6
}

/** Every filled value carries a comma, so the comma splits all of them and no word order is left to choose. */
export const everyValueHasComma = (values: string[]): boolean => {
  const filled = values.map((value) => value.trim()).filter(Boolean)
  return filled.length > 0 && filled.every((value) => value.includes(','))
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
 * Every column is known and there is no encoding fix, so the columns step adds nothing. A header that only
 * contains a known word, a tied date order or non-email values are guesses, so the admin checks them.
 */
export const canSkipMatch = (
  match: Pick<MatchResult, 'targets' | 'exact'>,
  table: Pick<Table, 'fixes' | 'rows'>
): boolean => {
  const { targets, exact } = match
  return (
    !targets.some((target) => target === 'skip' || target === 'fullName') &&
    (targets.includes('name') || targets.includes('surname')) &&
    !table.fixes.some((fix) => fix.kind === 'encoding') &&
    targets.every((target, index) => {
      if (target === 'extra') return true
      if (!exact[index]) return false
      const values = table.rows.map((row) => row[index] ?? '')
      if (target === 'birthDate') return !dateOrderDoubt(values)
      if (target === 'email') return !emailDoubt(values)
      return true
    })
  )
}
