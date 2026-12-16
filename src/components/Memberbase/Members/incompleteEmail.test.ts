import { isIncompleteEmail } from './incompleteEmail'

// The examples of saas-backend's org members filter tests.
describe('isIncompleteEmail', () => {
  it.each(['adult18@example.com', 'minor17@example.com', 'other-member@example.com', 'a.b(c@example.com'])(
    'accepts %s',
    (email) => {
      expect(isIncompleteEmail(email)).toBe(false)
    }
  )

  it.each(['nobirth@localhost', 'bad address', 'a@b <c.d>', 'two@@example.com'])('flags %s', (email) => {
    expect(isIncompleteEmail(email)).toBe(true)
  })

  it('leaves a missing email to the no-email rows', () => {
    expect(isIncompleteEmail('')).toBe(false)
  })
})
