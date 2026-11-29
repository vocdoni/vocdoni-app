import { fireEvent, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppEnvProvider } from '~src/app-env'
import { buildAppEnv } from '~src/app-env-build'
import { render } from '~src/test-utils'
import { CookieConsent } from './CookieConsent'
import { getCookieConsent, setCookieConsent } from './utils'

const mockTagManagerInitialize = vi.fn()

vi.mock('react-gtm-module', () => ({
  default: {
    initialize: mockTagManagerInitialize,
  },
  initialize: mockTagManagerInitialize,
}))

const clearConsentCookie = () => {
  document.cookie = 'vocdoni-cookie-consent=; Path=/; Max-Age=0'
}

const renderCookieConsent = () =>
  render(
    <AppEnvProvider value={{ ...buildAppEnv({}), GTM_CONTAINER_ID: 'GTM-TEST' }}>
      <CookieConsent />
    </AppEnvProvider>
  )

describe('CookieConsent', () => {
  beforeEach(() => {
    clearConsentCookie()
    localStorage.clear()
    mockTagManagerInitialize.mockClear()
    window.history.pushState({}, '', '/processes/0x1234')
  })

  it('stores accepted consent without initializing GTM directly', () => {
    renderCookieConsent()

    fireEvent.click(screen.getByRole('button', { name: 'Accept' }))

    expect(getCookieConsent()).toBe('accepted')
    expect(mockTagManagerInitialize).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('stores rejected consent without initializing GTM directly', () => {
    renderCookieConsent()

    fireEvent.click(screen.getByRole('button', { name: 'Reject' }))

    expect(getCookieConsent()).toBe('rejected')
    expect(mockTagManagerInitialize).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('stays hidden and does not initialize GTM when consent was already accepted', () => {
    setCookieConsent(true)

    renderCookieConsent()

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(mockTagManagerInitialize).not.toHaveBeenCalled()
  })
})
