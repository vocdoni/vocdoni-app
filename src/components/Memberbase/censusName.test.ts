import type { Group } from '~src/queries/groups'
import { CENSUS_NAME_MAX_LENGTH, censusNameError, nextDuplicateName, normalizeCensusName } from './censusName'

const census = (id: string, title: string) => ({ id, title }) as Group

describe('normalizeCensusName', () => {
  it('trims the ends and collapses inner whitespace', () => {
    expect(normalizeCensusName('  Board   of\tdirectors ')).toBe('Board of directors')
  })
})

describe('censusNameError', () => {
  const groups = [census('a', 'Café members'), census('b', 'Assembly')]

  it('requires a name once normalized', () => {
    expect(censusNameError('   ', groups)).toBe('required')
  })

  it('accepts a name of exactly the maximum length and rejects one more character', () => {
    expect(censusNameError('x'.repeat(CENSUS_NAME_MAX_LENGTH), [])).toBeNull()
    expect(censusNameError('x'.repeat(CENSUS_NAME_MAX_LENGTH + 1), [])).toBe('too_long')
  })

  it('treats names that differ only in case or accents as duplicates', () => {
    expect(censusNameError('  cafe   MEMBERS ', groups)).toBe('duplicate')
    expect(censusNameError('assembly', groups)).toBe('duplicate')
  })

  it('does not clash a census with its own name when renaming it', () => {
    expect(censusNameError('Assembly', groups, 'b')).toBeNull()
    expect(censusNameError('Assembly', groups, 'a')).toBe('duplicate')
  })

  it('accepts a new name', () => {
    expect(censusNameError('Board', groups)).toBeNull()
  })
})

describe('nextDuplicateName', () => {
  it('counts up from 2 past the names already taken', () => {
    expect(nextDuplicateName('Assembly', [census('a', 'Assembly')])).toBe('Assembly (2)')
    const groups = [census('a', 'Assembly'), census('b', 'Assembly (2)')]
    expect(nextDuplicateName('Assembly', groups)).toBe('Assembly (3)')
  })

  it('shortens the title so the duplicate still fits the length limit', () => {
    const title = 'x'.repeat(CENSUS_NAME_MAX_LENGTH)
    const name = nextDuplicateName(title, [census('a', title)])
    expect(name.endsWith(' (2)')).toBe(true)
    expect(Array.from(name).length).toBe(CENSUS_NAME_MAX_LENGTH)
  })
  it('never leaves a double space where the title is cut', () => {
    const title = `${'x'.repeat(55)} ${'y'.repeat(4)}`
    expect(nextDuplicateName(title, [census('a', title)])).toBe(`${'x'.repeat(55)} (2)`)
  })
})
