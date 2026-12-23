import type { MemberRecord } from './detectIssues'
import { nameColumn, previewFields } from './previewColumns'

describe('previewFields', () => {
  it('leaves out a column no member of the file has a value for', () => {
    const records: MemberRecord[] = [
      { name: 'Ada', surname: 'Puig', email: 'ada@x.org' },
      { name: 'Joan', surname: 'Mas', email: '' },
    ]

    expect(previewFields(records)).toEqual(['name', 'surname', 'email'])
  })

  it('keeps a column when one member of the file has a value for it', () => {
    const records: MemberRecord[] = [{ name: 'Ada' }, { name: 'Joan', phone: '600111222' }]

    expect(previewFields(records)).toContain('phone')
  })

  it('leaves out the member number when no member has one', () => {
    expect(previewFields([{ name: 'Ada' }])).not.toContain('memberNumber')
  })

  it('treats a value of only spaces as empty', () => {
    expect(previewFields([{ name: 'Ada', phone: '   ' }])).not.toContain('phone')
  })
})

describe('nameColumn', () => {
  it('titles both parts when the file brings both', () => {
    expect(nameColumn(['name', 'surname'])).toBe('full')
  })

  it('titles the one part the file brings', () => {
    expect(nameColumn(['name', 'email'])).toBe('name')
    expect(nameColumn(['surname'])).toBe('surname')
  })
})
