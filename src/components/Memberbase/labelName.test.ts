import type { MemberLabel } from '~src/queries/labels'
import { labelNameError, LABEL_NAME_MAX_LENGTH, normalizeLabelName } from './labelName'

const label = (id: string, name: string) => ({ id, name }) as MemberLabel

describe('normalizeLabelName', () => {
  it('trims the ends and composes accents, and keeps inner whitespace as typed', () => {
    expect(normalizeLabelName('  Vip   a casa ')).toBe('Vip   a casa')
    expect(normalizeLabelName('Café')).toBe('Café')
  })
})

describe('labelNameError', () => {
  const labels = [label('a', 'Urgent'), label('b', 'Café')]

  it('requires a name once normalized', () => {
    expect(labelNameError('   ', labels)).toBe('required')
  })

  it('counts characters, so an accent counts as one', () => {
    expect(labelNameError('x'.repeat(LABEL_NAME_MAX_LENGTH), [])).toBeNull()
    expect(labelNameError('x'.repeat(LABEL_NAME_MAX_LENGTH + 1), [])).toBe('too_long')
    expect(labelNameError('é'.repeat(LABEL_NAME_MAX_LENGTH), [])).toBeNull()
  })

  it('counts the inner spaces the backend keeps', () => {
    expect(labelNameError(`a${' '.repeat(30)}b`, [])).toBe('too_long')
  })

  it('refuses control and format characters, such as a tab or a zero-width space', () => {
    expect(labelNameError('a\tb', [])).toBe('invalid')
    expect(labelNameError('a\u200Bb', [])).toBe('invalid')
    expect(labelNameError('\tLate\n', [])).toBeNull()
  })

  it('treats names that differ only in case or accents as duplicates', () => {
    expect(labelNameError('  urgent ', labels)).toBe('duplicate')
    expect(labelNameError('CAFE', labels)).toBe('duplicate')
  })

  it('matches the backend key: inner spaces do not tell names apart', () => {
    expect(labelNameError('urgent  now', [label('a', 'Urgent now')])).toBe('duplicate')
  })

  it('keeps Cyrillic marks, so й is not a duplicate of и, nor ё of е', () => {
    expect(labelNameError('й', [label('a', 'и')])).toBeNull()
    expect(labelNameError('ё', [label('a', 'е')])).toBeNull()
  })

  it('folds Latin accents, so é is a duplicate of e', () => {
    expect(labelNameError('é', [label('a', 'e')])).toBe('duplicate')
  })

  it('keeps the marks of other scripts, so they are not duplicates of the bare letters', () => {
    // Hebrew sheva (U+05B0) is outside the Latin combining range the backend strips
    expect(labelNameError('k', [label('a', 'k\u05B0')])).toBeNull()
  })

  it('does not clash a label with its own name when renaming it', () => {
    expect(labelNameError('Urgent', labels, 'a')).toBeNull()
    expect(labelNameError('Urgent', labels, 'b')).toBe('duplicate')
  })

  it('accepts a new name', () => {
    expect(labelNameError('Late', labels)).toBeNull()
  })
})
