import { describe, expect, it } from 'vitest'
import { maskIfNeeded } from './maskIfNeeded'

describe('maskIfNeeded', () => {
  it('returns an empty string for a missing value', () => {
    expect(maskIfNeeded('nationalId', undefined)).toBe('')
    expect(maskIfNeeded('phone', '')).toBe('')
  })

  it('keeps the last four characters of a national ID', () => {
    expect(maskIfNeeded('nationalId', '12345678Z')).toBe('•••••678Z')
  })

  it('fully masks the phone and the password', () => {
    expect(maskIfNeeded('phone', '+34600000000')).toBe('*********')
    expect(maskIfNeeded('password', 'secret')).toBe('*********')
  })

  it('returns other fields as they are', () => {
    expect(maskIfNeeded('email', 'ana@example.com')).toBe('ana@example.com')
  })
})
