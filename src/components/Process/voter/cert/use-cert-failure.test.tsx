import { renderHook } from '@testing-library/react'
import { VocdoniApiError } from '@vocdoni/api-client'
import type { ReactNode } from 'react'
import { AllProviders } from '~src/test-utils'
import { useCertFailureMessage } from './use-cert-failure'

const refused = (code: number) => new VocdoniApiError(400, { error: 'auth failed', code }, 'auth failed', code)

const wrapper = ({ children }: { children: ReactNode }) => <AllProviders>{children}</AllProviders>

/** The sentence the screen shows for a failed redeem, from the failure the SDK reports. */
const messageOf = (failure: { code: string; cause: unknown }) => {
  const { result } = renderHook(() => useCertFailureMessage(), { wrapper })
  return result.current(failure)
}

describe('useCertFailureMessage', () => {
  it('a refused code says the certificate sign-in expired, with no census claim', () => {
    expect(messageOf({ code: 'code_refused', cause: refused(40802) })).toBe('csp.cert.errors.code_refused')
  })

  it('a refused code with a contact also blames the contact, which may not match', () => {
    expect(messageOf({ code: 'code_refused_contact', cause: refused(40802) })).toBe(
      'csp.cert.errors.code_refused_contact'
    )
  })

  it('an older backend answers a refused code with 40029, read the same way', () => {
    expect(messageOf({ code: 'code_refused_contact', cause: refused(40029) })).toBe(
      'csp.cert.errors.code_refused_contact'
    )
  })

  it('rate limits keep their own sentence (40017)', () => {
    expect(messageOf({ code: 'redeem_failed', cause: refused(40017) })).toBe(
      'Too many attempts. Please try again later.'
    )
  })

  it('a failure the app does not word keeps the generic certificate sentence, and is logged', () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    expect(messageOf({ code: 'redeem_failed', cause: new Error('network down') })).toBe('csp.cert.errors.generic')
    expect(logged).toHaveBeenCalled()
    logged.mockRestore()
  })
})
