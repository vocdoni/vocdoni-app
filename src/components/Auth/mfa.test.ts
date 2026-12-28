import { ApiError } from './api'
import { isMFAChallenge, retryAfterMinutes, signInWithPasskey, verifyMFAPasskey } from './mfa'

const apiMock = vi.fn()
const assertionMock = vi.fn()

vi.mock('./api', async () => ({
  ...(await vi.importActual<typeof import('./api')>('./api')),
  api: (...args: unknown[]) => apiMock(...args),
}))
vi.mock('./webauthn', () => ({ getPasskeyAssertion: (publicKey: unknown) => assertionMock(publicKey) }))

beforeEach(() => vi.clearAllMocks())

describe('mfa', () => {
  it('tells a challenge from a session', () => {
    expect(isMFAChallenge({ mfaRequired: true, mfaToken: 'm', methods: ['otp'], expiresAt: 'x' })).toBe(true)
    expect(isMFAChallenge({ token: 't', expirity: 'e' })).toBe(false)
    expect(isMFAChallenge(undefined)).toBe(false)
  })

  it('reads the throttle wait in whole minutes', () => {
    const throttled = (retryAfter?: string) => {
      const headers = new Headers(retryAfter ? { 'Retry-After': retryAfter } : {})
      return new ApiError({ error: 'throttled', code: 40169 }, { headers } as Response)
    }
    expect(retryAfterMinutes(throttled('61'))).toBe(2)
    expect(retryAfterMinutes(throttled('900'))).toBe(15)
    expect(retryAfterMinutes(throttled())).toBeUndefined()
    expect(retryAfterMinutes(new Error('x'))).toBeUndefined()
  })

  it('signs in with a passkey alone', async () => {
    apiMock.mockResolvedValueOnce({ publicKey: { challenge: 'c' }, ceremony: 'cer' })
    apiMock.mockResolvedValueOnce({ token: 't', expirity: 'e' })
    assertionMock.mockResolvedValueOnce({ id: 'cred' })

    await expect(signInWithPasskey()).resolves.toEqual({ token: 't', expirity: 'e' })
    expect(assertionMock).toHaveBeenCalledWith({ challenge: 'c' })
    expect(apiMock.mock.calls[1][0]).toBe('auth/passkey/login')
    expect(apiMock.mock.calls[1][1].body).toEqual({ ceremony: 'cer', credential: { id: 'cred' } })
  })

  it('answers a sign-in challenge with a passkey', async () => {
    apiMock.mockResolvedValueOnce({ publicKey: { challenge: 'c' } })
    apiMock.mockResolvedValueOnce({ token: 't', expirity: 'e' })
    assertionMock.mockResolvedValueOnce({ id: 'cred' })

    await verifyMFAPasskey('mt')
    expect(apiMock.mock.calls[0]).toEqual(['auth/mfa/passkey/options', { method: 'POST', body: { mfaToken: 'mt' } }])
    expect(apiMock.mock.calls[1][1].body).toEqual({ mfaToken: 'mt', credential: { id: 'cred' } })
  })
})
