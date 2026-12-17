import { act, render, waitFor } from '@testing-library/react'
import { AnalyticsProvider } from './AnalyticsProvider'
import { OAUTH_CALLBACK_DONE_EVENT } from '~utils/analytics'

// The provider pulls the whole dashboard context in; stub every source so the
// test only exercises what it reports to PostHog.
const setPosthogOrganization = vi.fn()
const registerPosthogSuperProperties = vi.fn()
const initializePosthog = vi.fn()
const initializePlausible = vi.fn()
const initializeGTM = vi.fn()
const trackAnalyticsEvent = vi.fn()
const identifyPosthogUser = vi.fn()
const setPosthogSessionRecording = vi.fn()

vi.mock('~utils/analytics', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~utils/analytics')>()
  return {
    ...actual,
    initializePlausible: (...args: unknown[]) => initializePlausible(...args),
    initializeGTM: (...args: unknown[]) => initializeGTM(...args),
    initializePosthog: (...args: unknown[]) => initializePosthog(...args),
    applyPosthogConsent: vi.fn(),
    identifyPosthogUser: (...args: unknown[]) => identifyPosthogUser(...args),
    resetPosthogUser: vi.fn(),
    setPosthogSessionRecording: (...args: unknown[]) => setPosthogSessionRecording(...args),
    setPosthogOrganization: (...args: unknown[]) => setPosthogOrganization(...args),
    registerPosthogSuperProperties: (...args: unknown[]) => registerPosthogSuperProperties(...args),
    trackAnalyticsEvent: (...args: unknown[]) => trackAnalyticsEvent(...args),
  }
})

const appEnv = vi.hoisted(() => ({
  POSTHOG_KEY: 'phc_test',
  PLAUSIBLE_DOMAIN: 'app.vocdoni.io',
  GTM_CONTAINER_ID: 'GTM-TEST',
  HOME_PROCESS_ID: '0x1234',
  LANGUAGES: { ca: 'Català' },
}))

vi.mock('~src/app-env', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/app-env')>()
  return {
    ...actual,
    useAppEnv: () => appEnv,
    // The real hook reads the module-internal useAppEnv, not the stub above.
    useLanguagesEnv: () => actual.normalizeLanguages(appEnv.LANGUAGES),
  }
})
vi.mock('~components/Auth/useAuth', () => ({ useAuth: () => ({ isAuthenticated: true }) }))
const profile = vi.hoisted(() => ({ current: undefined as { id: string; email: string } | undefined }))
vi.mock('~queries/account', () => ({ useProfile: () => ({ data: profile.current }) }))
vi.mock('~components/Account/SaasAccountProvider', () => ({
  useSaasAccount: () => ({
    organization: {
      address: '0xabc',
      type: 'association',
      country: 'ES',
      size: '10',
      createdAt: '2026-01-01',
      account: { name: { default: 'Acme Coop' } },
    },
  }),
}))

// jsdom starts at `/`, which the mocked HOME_PROCESS_ID turns into the voting
// homepage — where the provider must initialize nothing. Every test below
// exercises the dashboard, so put the document on a dashboard path first.
beforeEach(() => {
  window.history.pushState({}, '', '/admin')
})

describe('AnalyticsProvider organization reporting', () => {
  beforeEach(() => {
    setPosthogOrganization.mockClear()
    registerPosthogSuperProperties.mockClear()
    initializePosthog.mockClear()
    localStorage.clear()
  })

  // Without a `name` property PostHog labels the group with its key, so every
  // organization shows up as a bare address in insights.
  it('sends the organization name as the group display name', () => {
    render(<AnalyticsProvider>{null}</AnalyticsProvider>)

    expect(setPosthogOrganization).toHaveBeenCalledWith('0xabc', expect.objectContaining({ name: 'Acme Coop' }))
  })

  // Group properties need the group analytics add-on to be queryable; the super
  // property lands on every event regardless.
  it('registers the organization name as a super property', () => {
    render(<AnalyticsProvider>{null}</AnalyticsProvider>)

    expect(registerPosthogSuperProperties).toHaveBeenCalledWith(
      expect.objectContaining({ org_address: '0xabc', org_name: 'Acme Coop' })
    )
  })
})

it('passes runtime voting-homepage configuration to the PostHog guard', () => {
  render(<AnalyticsProvider>{null}</AnalyticsProvider>)

  expect(initializePosthog).toHaveBeenCalledWith(
    expect.objectContaining({ homeProcessId: '0x1234', supportedLanguages: ['ca'] })
  )
})

// The init effect keys on the languages map; a per-render dependency would
// restart every sink on each render of the dashboard tree.
it('does not restart the analytics sinks when the provider re-renders', () => {
  initializePosthog.mockClear()
  initializePlausible.mockClear()
  const { rerender } = render(<AnalyticsProvider>{null}</AnalyticsProvider>)

  rerender(<AnalyticsProvider>{null}</AnalyticsProvider>)

  expect(initializePosthog).toHaveBeenCalledTimes(1)
  expect(initializePlausible).toHaveBeenCalledTimes(1)
})

// The provider mounts on the public voting pages too, so no sink may start
// there — not just PostHog.
describe.each(['/ca/processes/0x1234', '/ca/processes/0x1234/summary', '/', '/ca'])(
  'AnalyticsProvider on the voting page %s',
  (pathname) => {
    beforeEach(() => {
      initializePosthog.mockClear()
      initializePlausible.mockClear()
      initializeGTM.mockClear()
      window.history.pushState({}, '', pathname)
    })

    it('initializes no analytics sink', () => {
      render(<AnalyticsProvider>{null}</AnalyticsProvider>)

      expect(initializePosthog).not.toHaveBeenCalled()
      expect(initializePlausible).not.toHaveBeenCalled()
      expect(initializeGTM).not.toHaveBeenCalled()
    })
  }
)

describe('AnalyticsProvider consent handling', () => {
  beforeEach(() => {
    initializePosthog.mockClear()
    localStorage.clear()
  })

  it('passes an explicit acceptance through', () => {
    localStorage.setItem('vocdoni-cookie-consent', 'accepted')

    render(<AnalyticsProvider>{null}</AnalyticsProvider>)

    expect(initializePosthog).toHaveBeenCalledWith(expect.objectContaining({ consent: 'accepted' }))
  })

  // The stored value is user-editable; an unrecognised one must not be trusted
  // as a decision either way.
  it('treats an unrecognised stored value as no decision', () => {
    localStorage.setItem('vocdoni-cookie-consent', 'true')

    render(<AnalyticsProvider>{null}</AnalyticsProvider>)

    expect(initializePosthog).toHaveBeenCalledWith(expect.objectContaining({ consent: null }))
  })
})

it('sends the events the OAuth callback held back once analytics initialize', async () => {
  window.history.pushState({}, '', '/account/oauth/callback')
  trackAnalyticsEvent.mockClear()
  initializePosthog.mockClear()
  render(<AnalyticsProvider>{null}</AnalyticsProvider>)
  expect(initializePosthog).not.toHaveBeenCalled()

  const event = { name: 'user_logged_in', props: { method: 'google' } }
  window.history.pushState({}, '', '/admin')
  act(() => {
    window.dispatchEvent(new CustomEvent(OAUTH_CALLBACK_DONE_EVENT, { detail: [event] }))
  })
  await waitFor(() => expect(trackAnalyticsEvent).toHaveBeenCalledTimes(1))
  // forEach passes the index and array too: compare the first argument only
  expect(trackAnalyticsEvent.mock.calls[0][0]).toEqual(event)
  expect(initializePosthog).toHaveBeenCalled()
})

// PostHog has not started while the callback holds analytics back, so what the provider sets on it
// must be set again once the blackout ends.
it('sets the locale, organization, recording and identity once the OAuth callback is done', () => {
  window.history.pushState({}, '', '/account/oauth/callback')
  localStorage.setItem('vocdoni-cookie-consent', 'accepted')
  profile.current = { id: 'user-1', email: 'a@b.com' }
  identifyPosthogUser.mockReset().mockReturnValue(true)
  for (const fn of [registerPosthogSuperProperties, setPosthogOrganization, setPosthogSessionRecording]) fn.mockClear()
  render(<AnalyticsProvider>{null}</AnalyticsProvider>)
  expect(registerPosthogSuperProperties).not.toHaveBeenCalled()
  expect(setPosthogOrganization).not.toHaveBeenCalled()
  expect(setPosthogSessionRecording).not.toHaveBeenCalled()
  expect(identifyPosthogUser).not.toHaveBeenCalled()

  window.history.pushState({}, '', '/admin')
  act(() => {
    window.dispatchEvent(new CustomEvent(OAUTH_CALLBACK_DONE_EVENT, { detail: [] }))
  })

  expect(registerPosthogSuperProperties).toHaveBeenCalledWith({ locale: expect.any(String) })
  expect(setPosthogOrganization).toHaveBeenCalledWith('0xabc', expect.anything())
  expect(setPosthogSessionRecording).toHaveBeenCalledWith(true)
  expect(identifyPosthogUser).toHaveBeenCalledWith('user-1', expect.objectContaining({ email: 'a@b.com' }))
  profile.current = undefined
  localStorage.clear()
})

it('identifies again when the first identify found PostHog not started', () => {
  localStorage.setItem('vocdoni-cookie-consent', 'accepted')
  profile.current = { id: 'user-1', email: 'a@b.com' }
  identifyPosthogUser.mockReset().mockReturnValue(false)
  const { rerender } = render(<AnalyticsProvider>{null}</AnalyticsProvider>)
  expect(identifyPosthogUser).toHaveBeenCalledTimes(1)

  identifyPosthogUser.mockReturnValue(true)
  profile.current = { ...profile.current }
  rerender(<AnalyticsProvider>{null}</AnalyticsProvider>)
  expect(identifyPosthogUser).toHaveBeenCalledTimes(2)

  profile.current = { ...profile.current }
  rerender(<AnalyticsProvider>{null}</AnalyticsProvider>)
  expect(identifyPosthogUser).toHaveBeenCalledTimes(2)
  profile.current = undefined
  localStorage.clear()
})
