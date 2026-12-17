import { act } from '@testing-library/react'
import { render } from '~src/test-utils'
import { OAUTH_CALLBACK_DONE_EVENT } from '~utils/analytics'
import { CookieConsent } from './CookieConsent'

const initializeGTM = vi.fn()

vi.mock('./utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./utils')>()),
  initializeGTM: (...args: unknown[]) => initializeGTM(...args),
}))

beforeEach(() => {
  initializeGTM.mockClear()
  localStorage.clear()
  localStorage.setItem('vocdoni-cookie-consent', 'accepted')
})

afterEach(() => window.history.pushState({}, '', '/'))

describe('CookieConsent', () => {
  it('starts GTM on mount for a visitor who already answered the banner', () => {
    window.history.pushState({}, '', '/admin')
    render(<CookieConsent />, { appEnv: { GTM_CONTAINER_ID: 'GTM-TEST' } })

    expect(initializeGTM).toHaveBeenCalledWith(true, 'GTM-TEST')
  })

  // the callback URL carries a single-use code until the callback scrubs it and navigates away
  it('waits for the OAuth callback to finish before starting GTM', () => {
    window.history.pushState({}, '', '/en/account/oauth/callback#code=abc')
    render(<CookieConsent />, { appEnv: { GTM_CONTAINER_ID: 'GTM-TEST' } })
    expect(initializeGTM).not.toHaveBeenCalled()

    window.history.pushState({}, '', '/en/admin')
    act(() => {
      window.dispatchEvent(new CustomEvent(OAUTH_CALLBACK_DONE_EVENT, { detail: [] }))
    })

    expect(initializeGTM).toHaveBeenCalledWith(true, 'GTM-TEST')
  })
})
