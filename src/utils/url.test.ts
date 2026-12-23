import { describe, expect, it } from 'vitest'
import { normalizeLinkUrl, safeAppPath, withParam } from './url'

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

describe('normalizeLinkUrl', () => {
  it.each([
    ['https://vocdoni.io/path?a=1#section', 'https://vocdoni.io/path?a=1#section'],
    ['http://example.org', 'http://example.org'],
    ['  https://vocdoni.io  ', 'https://vocdoni.io'],
    ['www.example.org', 'https://www.example.org'],
    ['example.org/statutes.pdf', 'https://example.org/statutes.pdf'],
    ['example.org:8080/docs', 'https://example.org:8080/docs'],
    ['mailto:hello@vocdoni.io?subject=Hello', 'mailto:hello@vocdoni.io?subject=Hello'],
    ['mailto:a@example.org,b@example.org?cc=c@example.org', 'mailto:a@example.org,b@example.org?cc=c@example.org'],
    ['hello@vocdoni.io', 'mailto:hello@vocdoni.io'],
    // An `@` in the query or fragment does not make an address an email
    ['https://example.org?user=a@b.com', 'https://example.org?user=a@b.com'],
    ['https://example.org#a@b', 'https://example.org#a@b'],
    ['example.org?user=a@b.com', 'https://example.org?user=a@b.com'],
    // Pasted or typed after the `https://` the field starts with
    ['https://https://vocdoni.io', 'https://vocdoni.io'],
    ['https://http://example.org', 'http://example.org'],
    ['https://hello@vocdoni.io', 'mailto:hello@vocdoni.io'],
  ])('turns %s into %s', (typed, expected) => {
    expect(normalizeLinkUrl(typed)).toBe(expected)
  })

  it.each([
    '',
    '   ',
    'https://',
    'https://vocdoni',
    'mailto:',
    'mailto:?cc=a@example.org',
    'word',
    'two words',
    '/relative/path',
    '//evil.example/path',
    '../up.html',
    '#section.two',
    'javascript:alert(1)',
    '  JAVASCRIPT:alert(document.domain)',
    'https://javascript:alert(1)',
    'java\tscript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'file:///etc/passwd.txt',
    'ftp://example.com/file',
    'blob:https://vocdoni.io/1234',
  ])('refuses %j', (typed) => {
    expect(normalizeLinkUrl(typed)).toBeUndefined()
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
