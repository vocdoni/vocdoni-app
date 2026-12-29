import userEvent from '@testing-library/user-event'
import { renderWithProviders, screen } from '~src/test-utils'
import { CookieConsent } from './CookieConsent'
import { COOKIE_CONSENT_CHANGE_EVENT, getCookieConsent, setCookieConsent } from './utils'

describe('CookieConsent', () => {
  const onConsentChange = vi.fn()

  beforeEach(() => {
    onConsentChange.mockReset()
    window.addEventListener(COOKIE_CONSENT_CHANGE_EVENT, onConsentChange)
  })

  afterEach(() => {})

  it('shows the banner when there is no stored choice', () => {
    renderWithProviders(<CookieConsent />)

    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  // Over an open layer it could not be used, and a tap on it would reach the row beneath
  it('sits under the overlay layers', () => {
    renderWithProviders(<CookieConsent />)

    expect(getComputedStyle(screen.getByRole('dialog')).zIndex).toBe('var(--chakra-z-index-banner)')
  })

  it('stores the acceptance, notifies listeners and closes the banner', async () => {
    const user = userEvent.setup()
    renderWithProviders(<CookieConsent />)

    await user.click(screen.getByRole('button', { name: 'Accept' }))

    expect(getCookieConsent()).toBe('accepted')
    expect(onConsentChange).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('stores the rejection, notifies listeners and closes the banner', async () => {
    const user = userEvent.setup()
    renderWithProviders(<CookieConsent />)

    await user.click(screen.getByRole('button', { name: 'Reject' }))

    expect(getCookieConsent()).toBe('rejected')
    expect(onConsentChange).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('does not show the banner when a choice is already stored', () => {
    setCookieConsent(true)

    renderWithProviders(<CookieConsent />)

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
