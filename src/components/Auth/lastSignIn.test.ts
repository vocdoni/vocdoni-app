import { getLastSignInMethod, setLastSignInMethod } from './lastSignIn'

beforeEach(() => localStorage.clear())

describe('last sign-in method', () => {
  it('is empty until a sign-in stores one', () => {
    expect(getLastSignInMethod()).toBeNull()
  })

  it('returns the stored method', () => {
    setLastSignInMethod('google')
    expect(getLastSignInMethod()).toBe('google')
    setLastSignInMethod('password')
    expect(getLastSignInMethod()).toBe('password')
  })

  it('ignores an unknown stored value', () => {
    localStorage.setItem('vocdoni.signin.last', 'someone@example.com')
    expect(getLastSignInMethod()).toBeNull()
  })

  it('stores nothing but the method', () => {
    setLastSignInMethod('passkey')
    expect(localStorage.length).toBe(1)
    expect(localStorage.getItem('vocdoni.signin.last')).toBe('passkey')
  })
})
