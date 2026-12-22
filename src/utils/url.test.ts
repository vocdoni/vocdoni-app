import { describe, expect, it } from 'vitest'
import { safeAppPath, withParam } from './url'

describe('withParam', () => {
  it('appends to a bare path', () => {
    expect(withParam('/account/verify', 'email', 'a@b.com')).toBe('/account/verify?email=a%40b.com')
  })

  it('keeps parameters the path already carries', () => {
    const url = withParam('/account/verify?type=professional-associations', 'email', 'a@b.com')

    const params = new URLSearchParams(url.split('?')[1])
    expect(params.get('type')).toBe('professional-associations')
    expect(params.get('email')).toBe('a@b.com')
    expect(url).not.toContain('?email')
  })

  it('overwrites a parameter of the same name', () => {
    expect(withParam('/x?email=old%40b.com', 'email', 'new@b.com')).toBe('/x?email=new%40b.com')
  })

  // A query written after `#` is part of the fragment, so the parameter would never be read back.
  it('keeps the fragment last', () => {
    expect(withParam('/x#top', 'email', 'a@b.com')).toBe('/x?email=a%40b.com#top')
  })

  it('keeps the fragment last when the path already has params', () => {
    expect(withParam('/x?type=ngos#top', 'email', 'a@b.com')).toBe('/x?type=ngos&email=a%40b.com#top')
  })

  it('does not mistake a question mark inside the fragment for a query', () => {
    expect(withParam('/x#a?b', 'email', 'a@b.com')).toBe('/x?email=a%40b.com#a?b')
  })
})

describe('safeAppPath', () => {
  it('keeps root-relative app paths, query and fragment included', () => {
    expect(safeAppPath('/admin/processes?tab=2#top', '/admin')).toBe('/admin/processes?tab=2#top')
  })

  it.each([
    null,
    undefined,
    '',
    'admin',
    'https://evil.example/x',
    '//evil.example',
    '/\\evil.example',
    'javascript:alert(1)',
  ])('falls back for %s', (path) => {
    expect(safeAppPath(path, '/admin')).toBe('/admin')
  })
})
