import { describe, expect, it } from 'vitest'
import { isSafeLinkUrl, withParam } from './url'

describe('isSafeLinkUrl', () => {
  it.each([
    'https://vocdoni.io',
    'https://vocdoni.io/path?a=1#section',
    'http://example.com',
    'HTTPS://VOCDONI.IO/Docs',
    '  https://vocdoni.io  ',
    'mailto:hello@vocdoni.io',
    'mailto:hello@vocdoni.io?subject=Hello',
    'MAILTO:hello@vocdoni.io',
  ])('accepts safe URL: %s', (url) => {
    expect(isSafeLinkUrl(url)).toBe(true)
  })

  it.each([
    '',
    '   ',
    'https://',
    'http://',
    'mailto:',
    'mailto:   ',
    'not-a-url',
    '/relative/path',
    '//evil.example/path',
    'javascript:alert(1)',
    'JAVASCRIPT:alert(1)',
    '  javascript:alert(1)',
    'java\tscript:alert(1)',
    'java\nscript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'file:///etc/passwd',
    'ftp://example.com/file',
    'blob:https://vocdoni.io/1234',
  ])('rejects unsafe or invalid URL: %s', (url) => {
    expect(isSafeLinkUrl(url)).toBe(false)
  })
})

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
