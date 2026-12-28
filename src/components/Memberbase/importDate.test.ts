import { formatImportDay } from './importDate'

describe('formatImportDay', () => {
  // Noon UTC keeps the day the same in every time zone
  const createdAt = '2026-12-15T12:00:00Z'

  it('writes the day and the month in words, in the language given', () => {
    expect(formatImportDay(createdAt, 'en')).toBe('December 15')
    expect(formatImportDay(createdAt, 'es')).toBe('15 de diciembre')
  })
})
