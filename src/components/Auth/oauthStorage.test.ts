import { clearOAuthStorage } from './oauthStorage'

describe('OAuth storage', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
  })

  it('removes the wallet-based sign-in keys and leaves unrelated storage intact', () => {
    localStorage.setItem('authToken', 'token')
    localStorage.setItem('authExpiry', 'expiry')
    localStorage.setItem('authRegistered', 'true')
    localStorage.setItem('localstorage-wallet-seed', '{"type":"plain","pk":"0x1"}')
    sessionStorage.setItem('session-wallet-encryption-key', 'secret')
    localStorage.setItem('auth.token', 'sdk-token')

    clearOAuthStorage()

    expect(localStorage.getItem('authToken')).toBeNull()
    expect(localStorage.getItem('authExpiry')).toBeNull()
    expect(localStorage.getItem('authRegistered')).toBeNull()
    expect(localStorage.getItem('localstorage-wallet-seed')).toBeNull()
    expect(sessionStorage.getItem('session-wallet-encryption-key')).toBeNull()
    // The SDK's own token lives under a different key and must not be touched.
    expect(localStorage.getItem('auth.token')).toBe('sdk-token')
  })

  it('does not throw when storage access is blocked', () => {
    // Restore spies in finally so jsdom teardown is not affected by the throwing mock.
    const spyLs = vi.spyOn(localStorage, 'removeItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError')
    })
    const spySs = vi.spyOn(sessionStorage, 'removeItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError')
    })
    try {
      clearOAuthStorage()
    } finally {
      spyLs.mockRestore()
      spySs.mockRestore()
    }
  })
})
