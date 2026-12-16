import type { MemberLabel } from '~src/queries/labels'
import { labelNameError, LABEL_NAME_MAX_LENGTH, normalizeLabelName } from './labelName'

const label = (id: string, name: string) => ({ id, name }) as MemberLabel

describe('normalizeLabelName', () => {
  it('trims the ends, collapses inner whitespace and composes accents', () => {
    expect(normalizeLabelName('  Vip   a\tcasa ')).toBe('Vip a casa')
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

  it('treats names that differ only in case or accents as duplicates', () => {
    expect(labelNameError('  urgent ', labels)).toBe('duplicate')
    expect(labelNameError('CAFE', labels)).toBe('duplicate')
  })

  it('does not clash a label with its own name when renaming it', () => {
    expect(labelNameError('Urgent', labels, 'a')).toBeNull()
    expect(labelNameError('Urgent', labels, 'b')).toBe('duplicate')
  })

  it('accepts a new name', () => {
    expect(labelNameError('Late', labels)).toBeNull()
  })
})
