const mockPlausibleInit = vi.fn()
const mockPlausibleTrack = vi.fn()

vi.mock('@plausible-analytics/tracker', () => ({
  init: mockPlausibleInit,
  track: mockPlausibleTrack,
}))

const mockGtmInitialize = vi.fn()
const mockGtmDataLayer = vi.fn()

vi.mock('react-gtm-module', () => ({
  initialize: mockGtmInitialize,
  dataLayer: mockGtmDataLayer,
}))

const mockPosthog = {
  init: vi.fn(),
  capture: vi.fn(),
  identify: vi.fn(),
  reset: vi.fn(),
  group: vi.fn(),
  register: vi.fn(),
  set_config: vi.fn(),
  opt_in_capturing: vi.fn(),
  opt_out_capturing: vi.fn(),
  has_opted_out_capturing: vi.fn(() => false),
  startSessionRecording: vi.fn(),
  stopSessionRecording: vi.fn(),
  onFeatureFlags: vi.fn((_cb: () => void) => () => {}),
  isFeatureEnabled: vi.fn((_flag: string): boolean | undefined => undefined),
}

vi.mock('posthog-js', () => ({
  default: mockPosthog,
}))

describe('analytics initialization', () => {
  beforeEach(() => {
    vi.resetModules()
    mockPlausibleInit.mockClear()
    mockPlausibleTrack.mockClear()
    mockGtmInitialize.mockClear()
    mockGtmDataLayer.mockClear()
  })

  it('adds analytics client id to plausible custom properties on init', async () => {
    const { initializePlausible } = await import('./analytics')

    initializePlausible({ domain: 'example.com' }, 'client-1')
    await vi.waitFor(() => expect(mockPlausibleInit).toHaveBeenCalledTimes(1))

    const config = mockPlausibleInit.mock.calls[0][0]
    expect(config.customProperties).toEqual({ client: 'client-1' })
  })

  it('sets analytics client id in the GTM dataLayer on init', async () => {
    const { initializeGTM } = await import('./analytics')

    initializeGTM({ gtmId: 'GTM-XXXX' }, 'client-1')
    await vi.waitFor(() => expect(mockGtmInitialize).toHaveBeenCalledTimes(1))

    expect(mockGtmDataLayer).toHaveBeenCalledWith({
      dataLayer: { client: 'client-1' },
    })
  })
})

describe('analytics events tracked while a sink loads', () => {
  beforeEach(() => {
    vi.resetModules()
    mockPlausibleInit.mockClear()
    mockPlausibleTrack.mockClear()
    mockGtmInitialize.mockClear()
    mockGtmDataLayer.mockClear()
  })

  // the OAuth callback replays its held-back events right after init, before the tracker has loaded
  it('sends a Plausible event tracked right after init, once init ran', async () => {
    const { initializePlausible, trackPlausibleEvent } = await import('./analytics')

    initializePlausible({ domain: 'example.com' })
    trackPlausibleEvent({ name: 'LoggedIn', props: { method: 'google' } })

    await vi.waitFor(() => expect(mockPlausibleTrack).toHaveBeenCalledWith('LoggedIn', { props: { method: 'google' } }))
    expect(mockPlausibleInit.mock.invocationCallOrder[0]).toBeLessThan(mockPlausibleTrack.mock.invocationCallOrder[0])
  })

  it('sends a GTM event tracked right after init, once init ran', async () => {
    const { initializeGTM, trackGTMEvent } = await import('./analytics')

    initializeGTM({ gtmId: 'GTM-XXXX' })
    trackGTMEvent({ name: 'LoggedIn' })

    await vi.waitFor(() => expect(mockGtmDataLayer).toHaveBeenCalledWith({ dataLayer: { event: 'LoggedIn' } }))
    expect(mockGtmInitialize.mock.invocationCallOrder[0]).toBeLessThan(mockGtmDataLayer.mock.invocationCallOrder[0])
  })

  it('drops events for a sink that was never initialized', async () => {
    const { trackPlausibleEvent, trackGTMEvent } = await import('./analytics')

    trackPlausibleEvent({ name: 'LoggedIn' })
    trackGTMEvent({ name: 'LoggedIn' })
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(mockPlausibleTrack).not.toHaveBeenCalled()
    expect(mockGtmDataLayer).not.toHaveBeenCalled()
  })
})

describe('analytics error handling', () => {
  let consoleSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    vi.resetModules()
    mockPlausibleInit.mockReset()
    mockPlausibleTrack.mockReset()
    mockGtmInitialize.mockReset()
    mockGtmDataLayer.mockReset()
    consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    consoleSpy.mockRestore()
  })

  it('catches and logs an error when GTM initialize throws', async () => {
    mockGtmInitialize.mockImplementationOnce(() => {
      throw new Error('GTM init failed')
    })
    const { initializeGTM } = await import('./analytics')

    initializeGTM({ gtmId: 'GTM-XXXX' })

    await vi.waitFor(() => expect(consoleSpy).toHaveBeenCalledWith('Failed to initialize GTM:', expect.any(Error)))
  })

  it('catches and logs an error when Plausible init throws', async () => {
    mockPlausibleInit.mockImplementationOnce(() => {
      throw new Error('Plausible init failed')
    })
    const { initializePlausible } = await import('./analytics')

    initializePlausible({ domain: 'example.com' })

    await vi.waitFor(() =>
      expect(consoleSpy).toHaveBeenCalledWith('Failed to initialize Plausible:', expect.any(Error))
    )
  })

  it('catches and logs an error when Plausible track throws', async () => {
    mockPlausibleTrack.mockImplementationOnce(() => {
      throw new Error('Plausible track failed')
    })
    const { initializePlausible, trackPlausibleEvent } = await import('./analytics')

    initializePlausible({ domain: 'example.com' })
    await vi.waitFor(() => expect(mockPlausibleInit).toHaveBeenCalledTimes(1))

    trackPlausibleEvent({ name: 'Signup' })

    await vi.waitFor(() =>
      expect(consoleSpy).toHaveBeenCalledWith('Failed to track Plausible event:', expect.any(Error))
    )
  })

  it('catches and logs an error when GTM track dataLayer throws', async () => {
    const { initializeGTM, trackGTMEvent } = await import('./analytics')

    initializeGTM({ gtmId: 'GTM-XXXX' })
    await vi.waitFor(() => expect(mockGtmInitialize).toHaveBeenCalledTimes(1))

    mockGtmDataLayer.mockImplementationOnce(() => {
      throw new Error('GTM dataLayer failed')
    })
    trackGTMEvent({ name: 'Signup' })

    await vi.waitFor(() => expect(consoleSpy).toHaveBeenCalledWith('Failed to track GTM event:', expect.any(Error)))
  })
})

describe('posthog voting-path detection', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  it('matches public voting routes with and without language prefixes', async () => {
    const { isVotingPath } = await import('./analytics')

    expect(isVotingPath('/processes/0x1234')).toBe(true)
    expect(isVotingPath('/processes/0x1234/summary')).toBe(true)
    expect(isVotingPath('/es/processes/0x1234')).toBe(true)
    expect(isVotingPath('/pt-br/processes/0x1234/summary')).toBe(true)
  })

  it.each(['/ca/%70rocesses/0x1234', '/%63a/processes/0x1234', '/%63a'])(
    'excludes decoded voting routes at %s',
    async (pathname) => {
      const { isVotingPath } = await import('./analytics')

      expect(isVotingPath(pathname, { homeProcessId: '0x1234', supportedLanguages: ['ca'] })).toBe(true)
    }
  )

  it.each(['/fil/processes/0x1234', '/zh-hant/processes/0x1234/summary'])(
    'excludes voting routes in runtime-supported locales at %s',
    async (pathname) => {
      const { isVotingPath } = await import('./analytics')

      expect(isVotingPath(pathname, { supportedLanguages: ['fil', 'zh-hant'] })).toBe(true)
    }
  )

  it('does not treat an encoded slash as a route separator', async () => {
    const { isVotingPath } = await import('./analytics')

    expect(isVotingPath('/ca%2Fprocesses/0x1234')).toBe(false)
  })

  it('does not throw on malformed URL encoding', async () => {
    const { isVotingPath } = await import('./analytics')

    expect(isVotingPath('/ca/processes/%')).toBe(true)
    expect(isVotingPath('/bad%')).toBe(false)
  })

  it.each(['/', '/ca', '/ca/', '/pt-br/'])('matches the configured voting homepage at %s', async (pathname) => {
    const { isVotingPath } = await import('./analytics')

    expect(isVotingPath(pathname, { homeProcessId: '0x1234', supportedLanguages: ['ca', 'pt-br'] })).toBe(true)
  })

  it('does not exclude unrelated pages or an unconfigured homepage', async () => {
    const { isVotingPath } = await import('./analytics')
    const home = { homeProcessId: '0x1234', supportedLanguages: ['ca'] }

    expect(isVotingPath('/admin', home)).toBe(false)
    expect(isVotingPath('/ca/plans', home)).toBe(false)
    expect(isVotingPath('/unknown', home)).toBe(false)
    expect(isVotingPath('/ca', { ...home, homeProcessId: '  ' })).toBe(false)
  })

  it('does not match non-voting routes', async () => {
    const { isVotingPath } = await import('./analytics')

    expect(isVotingPath('/')).toBe(false)
    expect(isVotingPath('/processes')).toBe(false)
    expect(isVotingPath('/admin/processes/all')).toBe(false)
    expect(isVotingPath('/admin/process/0x1234')).toBe(false)
    expect(isVotingPath('/organization/0x1234')).toBe(false)
    expect(isVotingPath('/es/organization/0x1234')).toBe(false)
  })
})

// The privacy filters are private to analytics.ts; reach them the way posthog-js does,
// through the config initializePosthog hands to posthog.init. Init runs from a dashboard
// path because it deliberately refuses to start on a voting route.
const posthogConfigFromInit = async (votingRoutes: { homeProcessId?: string; supportedLanguages?: string[] } = {}) => {
  const { initializePosthog } = await import('./analytics')
  const pathname = window.location.pathname
  window.history.pushState({}, '', '/admin')
  mockPosthog.init.mockClear()
  initializePosthog({ key: 'phc_test', consent: null, ...votingRoutes })
  await vi.waitFor(() => expect(mockPosthog.init).toHaveBeenCalledTimes(1))
  window.history.pushState({}, '', pathname)
  return mockPosthog.init.mock.calls[0][1]
}

const beforeSendFromInit = async (votingRoutes?: { homeProcessId?: string; supportedLanguages?: string[] }) =>
  (await posthogConfigFromInit(votingRoutes)).before_send as (event: any) => any

const maskInputFromInit = async () =>
  (await posthogConfigFromInit()).session_recording.maskInputFn as (text: string, element?: HTMLElement) => string

describe('posthog url sanitization', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  const sanitizerFromInit = async () => {
    const beforeSend = await beforeSendFromInit()
    return (url: string) =>
      beforeSend({ event: '$pageview', properties: { $current_url: url } })?.properties.$current_url
  }

  it('strips sensitive query params from urls', async () => {
    const sanitize = await sanitizerFromInit()

    expect(sanitize('https://app.vocdoni.io/account/verify?email=a%40b.com&code=1234&foo=bar')).toBe(
      'https://app.vocdoni.io/account/verify?foo=bar'
    )
    expect(sanitize('https://app.vocdoni.io/account/password/reset?token=secret')).toBe(
      'https://app.vocdoni.io/account/password/reset'
    )
  })

  it('leaves clean or unparseable urls untouched', async () => {
    const sanitize = await sanitizerFromInit()

    expect(sanitize('https://app.vocdoni.io/admin?page=2')).toBe('https://app.vocdoni.io/admin?page=2')
    expect(sanitize('not a url')).toBe('not a url')
  })
})

describe('posthog session replay input masking', () => {
  beforeEach(() => {
    vi.resetModules()
    document.body.innerHTML = ''
  })

  it('masks input values by default', async () => {
    const posthogMaskInput = await maskInputFromInit()

    const input = document.createElement('input')
    document.body.appendChild(input)

    expect(posthogMaskInput('ada@lovelace.org', input)).toBe('****************')
    expect(posthogMaskInput('anything')).toBe('********')
  })

  it('keeps values readable inside a data-ph-unmask subtree', async () => {
    const posthogMaskInput = await maskInputFromInit()

    const wrapper = document.createElement('div')
    wrapper.setAttribute('data-ph-unmask', '')
    const input = document.createElement('input')
    wrapper.appendChild(input)
    document.body.appendChild(wrapper)

    expect(posthogMaskInput('Vocdoni Association', input)).toBe('Vocdoni Association')
  })

  it('never unmasks passwords, even inside a data-ph-unmask subtree', async () => {
    const posthogMaskInput = await maskInputFromInit()

    const input = document.createElement('input')
    input.type = 'password'
    input.setAttribute('data-ph-unmask', '')
    document.body.appendChild(input)

    expect(posthogMaskInput('hunter2', input)).toBe('*******')
  })
})

describe('posthog before_send guard', () => {
  beforeEach(() => {
    vi.resetModules()
    window.history.pushState({}, '', '/')
  })

  it('drops any event captured on a voting route', async () => {
    const posthogBeforeSend = await beforeSendFromInit()

    const event = { event: '$pageview', properties: { $current_url: 'https://app.vocdoni.io/es/processes/0x1234' } }
    expect(posthogBeforeSend(event)).toBeNull()
  })

  it('drops events without a url when the window is on a voting route', async () => {
    const posthogBeforeSend = await beforeSendFromInit()

    window.history.pushState({}, '', '/processes/0x1234')
    const event = { event: '$snapshot', properties: {} }
    expect(posthogBeforeSend(event)).toBeNull()
  })

  it('drops stale dashboard events while the browser is on a voting route', async () => {
    const posthogBeforeSend = await beforeSendFromInit()

    window.history.pushState({}, '', '/processes/0x1234')
    const event = { event: '$pageleave', properties: { $current_url: 'https://app.vocdoni.io/admin' } }
    expect(posthogBeforeSend(event)).toBeNull()
  })

  it('drops events on the configured voting homepage', async () => {
    const posthogBeforeSend = await beforeSendFromInit({ homeProcessId: '0x1234', supportedLanguages: ['ca'] })

    window.history.pushState({}, '', '/ca/')
    const event = { event: '$snapshot', properties: {} }
    expect(posthogBeforeSend(event)).toBeNull()
  })

  it('keeps dashboard events without a URL when a voting homepage is configured', async () => {
    const posthogBeforeSend = await beforeSendFromInit({ homeProcessId: '0x1234', supportedLanguages: ['ca'] })

    window.history.pushState({}, '', '/admin')
    const event = { event: '$snapshot', properties: {} }
    expect(posthogBeforeSend(event)).toBe(event)
  })

  it('sanitizes urls on allowed events', async () => {
    const posthogBeforeSend = await beforeSendFromInit()

    const event = {
      event: '$pageview',
      properties: {
        $current_url: 'https://app.vocdoni.io/account/verify?email=a%40b.com',
        $referrer: 'https://app.vocdoni.io/account/signup?email=a%40b.com',
      },
    }
    const result = posthogBeforeSend(event)
    expect(result?.properties?.$current_url).toBe('https://app.vocdoni.io/account/verify')
    expect(result?.properties?.$referrer).toBe('https://app.vocdoni.io/account/signup')
  })

  it('returns null for null events', async () => {
    const posthogBeforeSend = await beforeSendFromInit()

    expect(posthogBeforeSend(null)).toBeNull()
  })

  it('redacts email addresses from exception payloads', async () => {
    const posthogBeforeSend = await beforeSendFromInit()

    const event = {
      event: '$exception',
      properties: {
        $current_url: 'https://app.vocdoni.io/admin',
        $exception_message: 'Failed to invite someone@example.com to the team',
        $exception_values: ['someone@example.com could not be reached'],
        $exception_list: [{ value: 'someone@example.com not found' }],
      },
    }
    const result = posthogBeforeSend(event)
    expect(result?.properties?.$exception_message).toBe('Failed to invite [redacted-email] to the team')
    expect(result?.properties?.$exception_values).toEqual(['[redacted-email] could not be reached'])
    expect(result?.properties?.$exception_list).toEqual([{ value: '[redacted-email] not found' }])
  })

  // Outlook's Safe Links scanner crawls every link we mail out and rejects a
  // promise with a bare string; it is bot traffic, not a user-facing failure.
  it('drops the Safe Links scanner rejection', async () => {
    const posthogBeforeSend = await beforeSendFromInit()

    const event = {
      event: '$exception',
      properties: {
        $current_url: 'https://app.vocdoni.io/en/organization/0xabc',
        $exception_values: [
          'Non-Error promise rejection captured with value: Object Not Found Matching Id:1, MethodName:update, ParamCount:4',
        ],
        $exception_list: [
          {
            type: 'UnhandledRejection',
            value:
              'Non-Error promise rejection captured with value: Object Not Found Matching Id:1, MethodName:update, ParamCount:4',
          },
        ],
      },
    }

    expect(posthogBeforeSend(event)).toBeNull()
  })

  it('drops the scanner rejection whatever the id and method it reports', async () => {
    const posthogBeforeSend = await beforeSendFromInit()

    const event = {
      event: '$exception',
      properties: {
        $exception_message:
          'Non-Error promise rejection captured with value: Object Not Found Matching Id:7, MethodName:simulateEvent, ParamCount:2',
      },
    }

    expect(posthogBeforeSend(event)).toBeNull()
  })

  it('keeps genuine non-Error rejections, which share the generic prefix', async () => {
    const posthogBeforeSend = await beforeSendFromInit()

    const event = {
      event: '$exception',
      properties: {
        $current_url: 'https://app.vocdoni.io/admin',
        // `$exception_list` is the shape posthog-js actually sends; keep
        // `$exception_values` alongside it so both branches of the filter are
        // exercised by the negative case too.
        $exception_values: ['Non-Error promise rejection captured with value: [object Object]'],
        $exception_list: [
          { type: 'UnhandledRejection', value: 'Non-Error promise rejection captured with value: [object Object]' },
        ],
      },
    }

    expect(posthogBeforeSend(event)).not.toBeNull()
  })

  it('keeps non-exception events that happen to mention the scanner string', async () => {
    const posthogBeforeSend = await beforeSendFromInit()

    const event = {
      event: 'process_created',
      properties: {
        $current_url: 'https://app.vocdoni.io/admin',
        $exception_message: 'Object Not Found Matching Id:1, MethodName:update, ParamCount:4',
      },
    }

    expect(posthogBeforeSend(event)).not.toBeNull()
  })

  it('drops any event whose $current_url is the oauth callback', async () => {
    const posthogBeforeSend = await beforeSendFromInit()

    const event = { event: '$pageview', properties: { $current_url: 'https://app.test/account/oauth/callback#code=x' } }
    expect(posthogBeforeSend(event)).toBeNull()
  })

  it('drops events without a url when the window is on the oauth callback', async () => {
    const posthogBeforeSend = await beforeSendFromInit()

    window.history.pushState({}, '', '/account/oauth/callback')
    const event = { event: '$snapshot', properties: {} }
    expect(posthogBeforeSend(event)).toBeNull()
  })
})

describe('isOAuthCallbackPath', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  it('matches the callback path with and without language prefixes', async () => {
    const { isOAuthCallbackPath } = await import('./analytics')

    expect(isOAuthCallbackPath('/account/oauth/callback')).toBe(true)
    expect(isOAuthCallbackPath('/ca/account/oauth/callback')).toBe(true)
    expect(isOAuthCallbackPath('/pt-br/account/oauth/callback/')).toBe(true)
  })

  it('does not match unrelated paths', async () => {
    const { isOAuthCallbackPath } = await import('./analytics')

    expect(isOAuthCallbackPath('/account/signin')).toBe(false)
    expect(isOAuthCallbackPath('/admin')).toBe(false)
    expect(isOAuthCallbackPath('/account/oauth')).toBe(false)
  })
})

describe('posthog initialization', () => {
  beforeEach(() => {
    vi.resetModules()
    Object.values(mockPosthog).forEach((fn) => fn.mockClear())
    mockPosthog.has_opted_out_capturing.mockReturnValue(false)
    window.history.pushState({}, '', '/')
  })

  it('initializes cookieless (memory persistence) before consent', async () => {
    const { initializePosthog } = await import('./analytics')

    initializePosthog({ key: 'phc_test', consent: null })
    await vi.waitFor(() => expect(mockPosthog.init).toHaveBeenCalledTimes(1))

    const [key, config] = mockPosthog.init.mock.calls[0]
    expect(key).toBe('phc_test')
    expect(config.api_host).toBe('https://eu.i.posthog.com')
    expect(config.persistence).toBe('memory')
    expect(config.person_profiles).toBe('identified_only')
    expect(config.disable_session_recording).toBe(true)
    expect(config.session_recording).toEqual({ maskAllInputs: true, maskInputFn: expect.any(Function) })
    expect(config.capture_exceptions).toBe(true)
  })

  it('initializes with cookie persistence when consent was already accepted', async () => {
    const { initializePosthog } = await import('./analytics')

    initializePosthog({ key: 'phc_test', host: 'https://relay.vocdoni.io', consent: 'accepted' })
    await vi.waitFor(() => expect(mockPosthog.init).toHaveBeenCalledTimes(1))

    const [, config] = mockPosthog.init.mock.calls[0]
    expect(config.api_host).toBe('https://relay.vocdoni.io')
    expect(config.persistence).toBe('localStorage+cookie')
  })

  it('registers the analytics client id as a super property', async () => {
    const { initializePosthog } = await import('./analytics')

    initializePosthog({ key: 'phc_test', analyticsClientId: 'client-1', consent: null })
    await vi.waitFor(() => expect(mockPosthog.register).toHaveBeenCalledWith({ client: 'client-1' }))
  })

  // `site` separates this app's events from vocdoni.io's in the shared PostHog
  // project; registering it at init (not in a React effect) means no init path
  // — including a retry after a failed chunk load — can miss it.
  it('registers the site marker at init', async () => {
    const { initializePosthog } = await import('./analytics')

    initializePosthog({ key: 'phc_test', consent: null })
    await vi.waitFor(() => expect(mockPosthog.register).toHaveBeenCalledWith({ site: 'app' }))
  })

  it('does not initialize without a key or when consent was rejected', async () => {
    const { initializePosthog } = await import('./analytics')

    initializePosthog({ key: '', consent: null })
    initializePosthog({ key: 'phc_test', consent: 'rejected' })

    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(mockPosthog.init).not.toHaveBeenCalled()
  })

  it('never initializes on a public voting route', async () => {
    const { initializePosthog } = await import('./analytics')

    window.history.pushState({}, '', '/ca/processes/0x1234')
    initializePosthog({ key: 'phc_test', consent: 'accepted' })

    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(mockPosthog.init).not.toHaveBeenCalled()
  })

  it.each(['/', '/ca/'])('never initializes on the configured voting homepage at %s', async (pathname) => {
    const { initializePosthog } = await import('./analytics')

    window.history.pushState({}, '', pathname)
    initializePosthog({
      key: 'phc_test',
      consent: 'accepted',
      homeProcessId: '0x1234',
      supportedLanguages: ['ca'],
    })

    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(mockPosthog.init).not.toHaveBeenCalled()
  })

  it('cancels initialization when navigation reaches a ballot while the SDK loads', async () => {
    const { initializePosthog } = await import('./analytics')

    initializePosthog({ key: 'phc_test', consent: 'accepted' })
    window.history.pushState({}, '', '/ca/processes/0x1234')

    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(mockPosthog.init).not.toHaveBeenCalled()

    window.history.pushState({}, '', '/admin')
    initializePosthog({ key: 'phc_test', consent: 'accepted' })
    await vi.waitFor(() => expect(mockPosthog.init).toHaveBeenCalledTimes(1))
  })

  it('does not call the SDK through queued helpers after canceling initialization', async () => {
    const analytics = await import('./analytics')

    analytics.initializePosthog({ key: 'phc_test', consent: 'accepted' })
    analytics.trackPosthogEvent({ name: 'Signup' })
    analytics.applyPosthogConsent('accepted')
    analytics.identifyPosthogUser('user-1')
    analytics.resetPosthogUser()
    analytics.setPosthogOrganization('0xabc')
    analytics.setPosthogSessionRecording(true)
    analytics.registerPosthogSuperProperties({ locale: 'ca' })
    window.history.pushState({}, '', '/ca/processes/0x1234')

    await new Promise((resolve) => setTimeout(resolve, 0))
    for (const method of Object.values(mockPosthog)) {
      expect(method).not.toHaveBeenCalled()
    }
  })

  it('keeps the configured homepage excluded by the SDK event filter', async () => {
    const { initializePosthog } = await import('./analytics')

    window.history.pushState({}, '', '/admin')
    initializePosthog({ key: 'phc_test', consent: null, homeProcessId: '0x1234', supportedLanguages: ['ca'] })
    await vi.waitFor(() => expect(mockPosthog.init).toHaveBeenCalledTimes(1))

    const [, config] = mockPosthog.init.mock.calls[0]
    const event = { event: '$pageview', properties: { $current_url: 'https://app.vocdoni.io/ca' } }
    expect(config.before_send(event)).toBeNull()
  })

  it('only initializes once', async () => {
    const { initializePosthog } = await import('./analytics')

    initializePosthog({ key: 'phc_test', consent: null })
    initializePosthog({ key: 'phc_test', consent: null })
    await vi.waitFor(() => expect(mockPosthog.init).toHaveBeenCalledTimes(1))
  })

  it('catches and logs an error when init throws', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockPosthog.init.mockImplementationOnce(() => {
      throw new Error('PostHog init failed')
    })
    const { initializePosthog } = await import('./analytics')

    initializePosthog({ key: 'phc_test', consent: null })

    await vi.waitFor(() => expect(consoleSpy).toHaveBeenCalledWith('Failed to initialize PostHog:', expect.any(Error)))
    consoleSpy.mockRestore()
  })

  // A failed init used to latch the "already started" guard forever, so a
  // transient failure disabled analytics until a full page reload.
  it('retries on a later attempt when the first init fails', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockPosthog.init.mockImplementationOnce(() => {
      throw new Error('PostHog init failed')
    })
    const { initializePosthog } = await import('./analytics')

    initializePosthog({ key: 'phc_test', consent: null })
    await vi.waitFor(() => expect(consoleSpy).toHaveBeenCalledWith('Failed to initialize PostHog:', expect.any(Error)))

    initializePosthog({ key: 'phc_test', consent: null })

    await vi.waitFor(() => expect(mockPosthog.init).toHaveBeenCalledTimes(2))
    consoleSpy.mockRestore()
  })
})

describe('posthog event tracking', () => {
  beforeEach(() => {
    vi.resetModules()
    Object.values(mockPosthog).forEach((fn) => fn.mockClear())
    mockPosthog.has_opted_out_capturing.mockReturnValue(false)
    window.history.pushState({}, '', '/')
  })

  it('does nothing before initialization', async () => {
    const { trackPosthogEvent } = await import('./analytics')

    trackPosthogEvent({ name: 'Signup' })

    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(mockPosthog.capture).not.toHaveBeenCalled()
  })

  it('maps legacy event names to the snake_case taxonomy', async () => {
    const { initializePosthog, trackPosthogEvent } = await import('./analytics')

    initializePosthog({ key: 'phc_test', consent: null })
    trackPosthogEvent({ name: 'Signup' })
    trackPosthogEvent({ name: 'ProcessCreated', props: { census_type: 'csp' } })

    await vi.waitFor(() => expect(mockPosthog.capture).toHaveBeenCalledTimes(2))
    expect(mockPosthog.capture).toHaveBeenNthCalledWith(1, 'account_signed_up', undefined)
    expect(mockPosthog.capture).toHaveBeenNthCalledWith(2, 'process_created', { census_type: 'csp' })
  })
})

describe('posthog consent lifecycle', () => {
  beforeEach(() => {
    vi.resetModules()
    Object.values(mockPosthog).forEach((fn) => fn.mockClear())
    mockPosthog.has_opted_out_capturing.mockReturnValue(false)
    window.history.pushState({}, '', '/')
  })

  it('does nothing before initialization', async () => {
    const { applyPosthogConsent } = await import('./analytics')

    applyPosthogConsent('accepted')

    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(mockPosthog.set_config).not.toHaveBeenCalled()
  })

  it('upgrades to cookie persistence when consent is accepted', async () => {
    const { applyPosthogConsent, initializePosthog } = await import('./analytics')

    initializePosthog({ key: 'phc_test', consent: null })
    applyPosthogConsent('accepted')

    await vi.waitFor(() => expect(mockPosthog.set_config).toHaveBeenCalledWith({ persistence: 'localStorage+cookie' }))
    expect(mockPosthog.opt_in_capturing).not.toHaveBeenCalled()
  })

  it('re-opts in a previously opted-out user on acceptance', async () => {
    mockPosthog.has_opted_out_capturing.mockReturnValue(true)
    const { applyPosthogConsent, initializePosthog } = await import('./analytics')

    initializePosthog({ key: 'phc_test', consent: null })
    applyPosthogConsent('accepted')

    await vi.waitFor(() => expect(mockPosthog.opt_in_capturing).toHaveBeenCalledTimes(1))
  })

  it('opts out and drops persisted state when consent is rejected', async () => {
    const { applyPosthogConsent, initializePosthog } = await import('./analytics')

    initializePosthog({ key: 'phc_test', consent: null })
    applyPosthogConsent('rejected')

    await vi.waitFor(() => expect(mockPosthog.opt_out_capturing).toHaveBeenCalledTimes(1))
    expect(mockPosthog.set_config).toHaveBeenCalledWith({ persistence: 'memory' })
    expect(mockPosthog.stopSessionRecording).toHaveBeenCalledTimes(1)
  })
})

describe('posthog session recording', () => {
  beforeEach(() => {
    vi.resetModules()
    Object.values(mockPosthog).forEach((fn) => fn.mockClear())
    mockPosthog.has_opted_out_capturing.mockReturnValue(false)
    window.history.pushState({}, '', '/')
  })

  it('does nothing before initialization', async () => {
    const { setPosthogSessionRecording } = await import('./analytics')

    setPosthogSessionRecording(true)

    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(mockPosthog.startSessionRecording).not.toHaveBeenCalled()
  })

  it('starts and stops recording after initialization', async () => {
    const { initializePosthog, setPosthogSessionRecording } = await import('./analytics')

    initializePosthog({ key: 'phc_test', consent: 'accepted' })
    setPosthogSessionRecording(true)
    await vi.waitFor(() => expect(mockPosthog.startSessionRecording).toHaveBeenCalledTimes(1))

    setPosthogSessionRecording(false)
    await vi.waitFor(() => expect(mockPosthog.stopSessionRecording).toHaveBeenCalledTimes(1))
  })
})

describe('posthog feature flags', () => {
  beforeEach(() => {
    vi.resetModules()
    Object.values(mockPosthog).forEach((fn) => fn.mockClear())
    mockPosthog.has_opted_out_capturing.mockReturnValue(false)
    mockPosthog.onFeatureFlags.mockImplementation(() => () => {})
    window.history.pushState({}, '', '/')
  })

  it('notifies listeners registered before initialization once flags load', async () => {
    let flagsLoadedCallback: (() => void) | undefined
    mockPosthog.onFeatureFlags.mockImplementation((cb: () => void) => {
      flagsLoadedCallback = cb
      return () => {}
    })
    mockPosthog.isFeatureEnabled.mockImplementation((flag: string) => flag === 'new-dashboard')

    const { initializePosthog, onPosthogFeatureFlags } = await import('./analytics')

    const seen: Array<boolean | undefined> = []
    onPosthogFeatureFlags((isEnabled) => seen.push(isEnabled('new-dashboard')))

    initializePosthog({ key: 'phc_test', consent: null })
    await vi.waitFor(() => expect(mockPosthog.onFeatureFlags).toHaveBeenCalledTimes(1))

    flagsLoadedCallback?.()
    expect(seen).toEqual([true])
  })

  it('stops notifying after unsubscribe', async () => {
    let flagsLoadedCallback: (() => void) | undefined
    mockPosthog.onFeatureFlags.mockImplementation((cb: () => void) => {
      flagsLoadedCallback = cb
      return () => {}
    })

    const { initializePosthog, onPosthogFeatureFlags } = await import('./analytics')

    const listener = vi.fn()
    const unsubscribe = onPosthogFeatureFlags(listener)

    initializePosthog({ key: 'phc_test', consent: null })
    await vi.waitFor(() => expect(mockPosthog.onFeatureFlags).toHaveBeenCalledTimes(1))

    unsubscribe()
    flagsLoadedCallback?.()
    expect(listener).not.toHaveBeenCalled()
  })
})

describe('posthog identity helpers', () => {
  beforeEach(() => {
    vi.resetModules()
    Object.values(mockPosthog).forEach((fn) => fn.mockClear())
    mockPosthog.has_opted_out_capturing.mockReturnValue(false)
    window.history.pushState({}, '', '/')
  })

  it('identifies, groups and resets only after initialization', async () => {
    const analytics = await import('./analytics')

    analytics.identifyPosthogUser('user-1')
    analytics.setPosthogOrganization('0xabc')
    analytics.resetPosthogUser()

    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(mockPosthog.identify).not.toHaveBeenCalled()
    expect(mockPosthog.group).not.toHaveBeenCalled()
    expect(mockPosthog.reset).not.toHaveBeenCalled()

    analytics.initializePosthog({ key: 'phc_test', consent: 'accepted' })
    analytics.identifyPosthogUser('user-1', { email: 'a@b.com' })
    analytics.setPosthogOrganization('0xabc', { type: 'company' })
    analytics.registerPosthogSuperProperties({ locale: 'ca' })
    analytics.resetPosthogUser()

    await vi.waitFor(() => expect(mockPosthog.reset).toHaveBeenCalledTimes(1))
    expect(mockPosthog.identify).toHaveBeenCalledWith('user-1', { email: 'a@b.com' })
    expect(mockPosthog.group).toHaveBeenCalledWith('organization', '0xabc', { type: 'company' })
    expect(mockPosthog.register).toHaveBeenCalledWith({ locale: 'ca' })
  })

  it('sets the remembered signup method once on the next identify', async () => {
    const analytics = await import('./analytics')

    analytics.initializePosthog({ key: 'phc_test', consent: 'accepted' })
    analytics.rememberSignupMethod('google')
    analytics.identifyPosthogUser('user-1', { email: 'a@b.com' })
    analytics.identifyPosthogUser('user-1', { email: 'a@b.com' })

    await vi.waitFor(() => expect(mockPosthog.identify).toHaveBeenCalledTimes(2))
    expect(mockPosthog.identify).toHaveBeenNthCalledWith(1, 'user-1', { email: 'a@b.com' }, { signup_method: 'google' })
    expect(mockPosthog.identify).toHaveBeenNthCalledWith(2, 'user-1', { email: 'a@b.com' })
  })

  // the OAuth callback holds PostHog back, so an identify can come before it starts
  it('reports an identify made before PostHog started and keeps its signup method', async () => {
    const analytics = await import('./analytics')

    analytics.rememberSignupMethod('google')
    expect(analytics.identifyPosthogUser('user-1')).toBe(false)
    analytics.initializePosthog({ key: 'phc_test', consent: 'accepted' })
    expect(analytics.identifyPosthogUser('user-1')).toBe(true)

    await vi.waitFor(() => expect(mockPosthog.identify).toHaveBeenCalledTimes(1))
    expect(mockPosthog.identify).toHaveBeenCalledWith('user-1', undefined, { signup_method: 'google' })
  })

  it('does not carry a remembered signup method over to the next user after a reset', async () => {
    const analytics = await import('./analytics')

    analytics.initializePosthog({ key: 'phc_test', consent: 'accepted' })
    analytics.rememberSignupMethod('password')
    analytics.resetPosthogUser()
    analytics.identifyPosthogUser('user-2', { email: 'b@b.com' })

    await vi.waitFor(() => expect(mockPosthog.identify).toHaveBeenCalledTimes(1))
    expect(mockPosthog.identify).toHaveBeenCalledWith('user-2', { email: 'b@b.com' })
  })

  it('keeps the signup method for an identify queued before a reset or a later remember', async () => {
    const analytics = await import('./analytics')

    analytics.initializePosthog({ key: 'phc_test', consent: 'accepted' })
    analytics.rememberSignupMethod('password', 'b@b.com')
    analytics.identifyPosthogUser('user-b', { email: 'b@b.com' })
    analytics.resetPosthogUser()
    analytics.identifyPosthogUser('user-a', { email: 'a@a.com' })
    analytics.rememberSignupMethod('google')

    await vi.waitFor(() => expect(mockPosthog.identify).toHaveBeenCalledTimes(2))
    expect(mockPosthog.identify).toHaveBeenNthCalledWith(
      1,
      'user-b',
      { email: 'b@b.com' },
      { signup_method: 'password' }
    )
    expect(mockPosthog.identify).toHaveBeenNthCalledWith(2, 'user-a', { email: 'a@a.com' })
  })

  it('applies an email-bound signup method only to the profile with that email', async () => {
    const analytics = await import('./analytics')

    analytics.initializePosthog({ key: 'phc_test', consent: 'accepted' })
    analytics.rememberSignupMethod('password', 'New@x.com')
    analytics.identifyPosthogUser('old', { email: 'old@x.com' })
    analytics.identifyPosthogUser('new', { email: 'new@x.com' })

    await vi.waitFor(() => expect(mockPosthog.identify).toHaveBeenCalledTimes(2))
    expect(mockPosthog.identify).toHaveBeenNthCalledWith(1, 'old', { email: 'old@x.com' })
    expect(mockPosthog.identify).toHaveBeenNthCalledWith(
      2,
      'new',
      { email: 'new@x.com' },
      { signup_method: 'password' }
    )
  })
})

describe('AnalyticsEvents export', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  it('keeps the legacy Plausible/GTM event names', async () => {
    const analytics = (await import('./analytics')) as unknown as Record<string, unknown>
    const events = analytics.AnalyticsEvents as Record<string, string>
    expect(events).toBeDefined()
    expect(events.AccountSignup).toBe('Signup')
    expect(events.OrganizationCreated).toBe('OrganizationCreated')
    expect(events.UserLoggedIn).toBe('LoggedIn')
    expect(events.ProcessCreated).toBe('ProcessCreated')
  })
})
