import { isIncompleteEmail } from './isIncompleteEmail'

// Some cases are saas-backend's org members filter fixtures; the rest pin how the backend's pattern reads
// whitespace, control characters and a final newline.
describe('isIncompleteEmail', () => {
  it.each([
    'adult18@example.com',
    'minor17@example.com',
    'other-member@example.com',
    'a.b(c@example.com',
    'a@b.c\n',
    'a\u00a0b@c.d',
  ])('accepts %j', (email) => {
    expect(isIncompleteEmail(email)).toBe(false)
  })

  it.each(['nobirth@localhost', 'bad address', 'a@b <c.d>', 'two@@example.com', 'a@b.c\n\n', 'a\u000b@b.c', 'a @b.c'])(
    'flags %j',
    (email) => {
      expect(isIncompleteEmail(email)).toBe(true)
    }
  )

  it('leaves a missing email to the no-email rows', () => {
    expect(isIncompleteEmail('')).toBe(false)
  })
})
