import { VocdoniApiError } from '@vocdoni/api-client'

const { createVocdoniApiClient } = vi.hoisted(() => ({
  createVocdoniApiClient: vi.fn(),
}))

vi.mock('~src/app-env-server', () => ({
  // Read APP_URL live from process.env so per-test overrides take effect
  // (the real getServerAppEnv memoizes for the process lifetime).
  getServerAppEnv: () => ({
    LANGUAGES: { en: 'English', ca: 'Catalan' },
    APP_URL: process.env.APP_URL,
    SAAS_URL: 'https://saas-api.example.test',
    SHOW_ORG_LOGO: process.env.SHOW_ORG_LOGO === 'true',
  }),
}))

vi.mock('~src/providers/vocdoni-client-config', () => ({
  createVocdoniApiClient,
}))

import {
  loadHomeProcessPublicPageData,
  loadOrganizationPublicPageData,
  loadProcessPublicPageData,
} from './publicPageData'

describe('public page data loaders', () => {
  beforeEach(() => {
    createVocdoniApiClient.mockReset()
  })

  afterEach(() => {
    delete process.env.APP_URL
    delete process.env.SHOW_ORG_LOGO
    delete process.env.TRUST_PROXY
  })

  it('hands the deployment SHOW_ORG_LOGO to the process brand', async () => {
    createVocdoniApiClient.mockReturnValue({
      organizations: {
        get: vi.fn().mockResolvedValue({
          address: '0xorg',
          name: { default: 'Acme' },
          logo: { default: 'https://cdn.example/acme.png' },
        }),
      },
      elections: { get: vi.fn().mockResolvedValue({ id: 'abc', orgAddress: 'org', questions: [] }), list: vi.fn() },
    })
    const pageContext = { routeParams: { lang: 'en', id: 'abc' }, headers: { host: 'app.example.org' } } as any

    expect((await loadProcessPublicPageData(pageContext))?.brand).toEqual({ branded: false, name: 'Acme' })
    process.env.SHOW_ORG_LOGO = 'true'
    expect((await loadProcessPublicPageData(pageContext))?.brand.logo).toBe('https://cdn.example/acme.png')
  })

  it('builds the organization client with the language the request asked for', async () => {
    // The API renders anything it produces on our behalf in this language, so an
    // SSR client that never received one would fall back to the backend default.
    createVocdoniApiClient.mockReturnValue({
      organizations: { get: vi.fn().mockResolvedValue({ address: '0xorg', account: {} }) },
      elections: { get: vi.fn(), list: vi.fn().mockResolvedValue({ processes: [], pagination: {} }) },
    })

    await loadOrganizationPublicPageData({
      routeParams: { lang: 'ca', address: '0xorg' },
      headers: { host: 'app.example.org', 'x-forwarded-proto': 'https' },
    } as any)

    expect(createVocdoniApiClient).toHaveBeenCalledWith('https://saas-api.example.test', 'ca')
  })

  it('builds the process client with the language the request asked for', async () => {
    createVocdoniApiClient.mockReturnValue({
      organizations: { get: vi.fn().mockResolvedValue({ address: '0xorg', account: {} }) },
      elections: {
        get: vi.fn().mockResolvedValue({ id: 'abc', address: '0xproc', orgAddress: 'org', questions: [] }),
        list: vi.fn(),
      },
    })

    await loadProcessPublicPageData({
      routeParams: { lang: 'ca', id: 'abc' },
      headers: { host: 'app.example.org', 'x-forwarded-proto': 'https' },
    } as any)

    expect(createVocdoniApiClient).toHaveBeenCalledWith('https://saas-api.example.test', 'ca')
  })

  it('renders a 404 when neither the SaaS API nor the archive know the organization', async () => {
    createVocdoniApiClient.mockReturnValue({
      organizations: { get: vi.fn().mockRejectedValue(new VocdoniApiError(404, {}, 'account not found')) },
      elections: { get: vi.fn(), list: vi.fn() },
    })
    // SaaS-unknown addresses fall back to the vochain archive; a gateway miss
    // must still render the public 404.
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ error: 'account not found' }), { status: 404 }) as Response)

    try {
      await loadOrganizationPublicPageData({
        routeParams: { lang: 'en', address: '0xmissing' },
        headers: { host: 'app.example.org', 'x-forwarded-proto': 'https' },
      } as any)
      throw new Error('Expected loadOrganizationPublicPageData() to throw')
    } catch (error) {
      expect((error as any)._pageContextAbort.abortStatusCode).toBe(404)
      expect((error as any)._pageContextAbort.abortReason).toContain('not found')
    } finally {
      fetchSpy.mockRestore()
    }
  })

  it('renders a 404 when the process id is malformed', async () => {
    createVocdoniApiClient.mockReturnValue({
      organizations: { get: vi.fn() },
      elections: {
        get: vi.fn().mockRejectedValue(new VocdoniApiError(400, {}, 'cannot parse electionId')),
        list: vi.fn(),
      },
    })

    try {
      await loadProcessPublicPageData({
        routeParams: { lang: 'en', id: 'broken-id' },
        headers: { host: 'app.example.org', 'x-forwarded-proto': 'https' },
      } as any)
      throw new Error('Expected loadProcessPublicPageData() to throw')
    } catch (error) {
      expect((error as any)._pageContextAbort.abortStatusCode).toBe(404)
      expect((error as any)._pageContextAbort.abortReason).toBe('cannot parse electionId')
    }
  })

  it('keeps non-not-found errors untouched', async () => {
    const upstreamError = new Error('upstream failed')

    createVocdoniApiClient.mockReturnValue({
      organizations: { get: vi.fn() },
      elections: { get: vi.fn().mockRejectedValue(upstreamError), list: vi.fn() },
    })

    await expect(
      loadProcessPublicPageData({
        routeParams: { lang: 'en', id: '0xprocess' },
        headers: { host: 'app.example.org', 'x-forwarded-proto': 'https' },
      } as any)
    ).rejects.toBe(upstreamError)
  })

  it('anchors the home process page on the roots rather than the process URLs', async () => {
    process.env.APP_URL = 'https://app.vocdoni.io'

    createVocdoniApiClient.mockReturnValue({
      organizations: {
        get: vi.fn().mockResolvedValue({
          address: '0xorganization',
          name: { en: 'Example Org' },
        }),
      },
      elections: {
        get: vi.fn().mockResolvedValue({
          id: '0xprocess',
          orgAddress: 'organization',
          title: { en: 'Board election 2026' },
          description: { en: 'Vote for the next board members.' },
        }),
        list: vi.fn(),
      },
    })

    const result = await loadHomeProcessPublicPageData({
      routeParams: { lang: 'ca', id: '0xprocess' },
      headers: { host: 'app.example.org', 'x-forwarded-proto': 'https' },
    } as any)

    // Metadata describes the process, but the canonical/alternate URLs are the
    // roots the process is actually served at.
    expect(result.meta.title).toContain('Board election 2026')
    expect(result.meta.canonicalUrl).toBe('https://app.vocdoni.io/ca')
    expect(result.meta.alternates).toContainEqual({ hrefLang: 'en', href: 'https://app.vocdoni.io/en' })
    expect(result.meta.alternates).toContainEqual({ hrefLang: 'x-default', href: 'https://app.vocdoni.io/en' })
  })

  it('prefers APP_URL over request headers when building public URLs', async () => {
    process.env.APP_URL = 'https://app.vocdoni.io'

    createVocdoniApiClient.mockReturnValue({
      organizations: {
        get: vi.fn().mockResolvedValue({
          address: '0xorganization',
          name: { en: 'Example Org' },
          description: { en: 'Example description' },
        }),
      },
      elections: {
        get: vi.fn(),
        list: vi.fn().mockResolvedValue({
          processes: [],
          pagination: {
            currentPage: 1,
            lastPage: 1,
          },
        }),
      },
    })

    const result = await loadOrganizationPublicPageData({
      routeParams: { lang: 'en', address: '0xorganization' },
      headers: { host: 'evil.example.org', 'x-forwarded-proto': 'https' },
    } as any)

    expect(result.meta.canonicalUrl).toBe('https://app.vocdoni.io/en/organization/0xorganization')
    expect(result.meta.alternates.every((alternate) => alternate.href.startsWith('https://app.vocdoni.io'))).toBe(true)
  })

  it('ignores spoofed forwarded host headers unless TRUST_PROXY=true', async () => {
    createVocdoniApiClient.mockReturnValue({
      organizations: {
        get: vi.fn().mockResolvedValue({ address: '0xorganization', name: { en: 'Example Org' } }),
      },
      elections: {
        get: vi.fn(),
        list: vi.fn().mockResolvedValue({ processes: [], pagination: { currentPage: 1, lastPage: 1 } }),
      },
    })

    const result = await loadOrganizationPublicPageData({
      routeParams: { lang: 'en', address: '0xorganization' },
      headers: { host: 'app.example.org', 'x-forwarded-host': 'evil.example', 'x-forwarded-proto': 'http' },
    } as any)

    expect(result.meta.canonicalUrl).toBe('https://app.example.org/en/organization/0xorganization')
  })

  it('uses only the first forwarded host when building public URLs without APP_URL', async () => {
    process.env.TRUST_PROXY = 'true'
    createVocdoniApiClient.mockReturnValue({
      organizations: {
        get: vi.fn().mockResolvedValue({ address: '0xorganization', name: { en: 'Example Org' } }),
      },
      elections: {
        get: vi.fn(),
        list: vi.fn().mockResolvedValue({ processes: [], pagination: { currentPage: 1, lastPage: 1 } }),
      },
    })

    const result = await loadOrganizationPublicPageData({
      routeParams: { lang: 'en', address: '0xorganization' },
      headers: { 'x-forwarded-host': 'localhost:13000,@evil.example', 'x-forwarded-proto': 'http' },
    } as any)

    expect(result.meta.canonicalUrl).toBe('http://localhost:13000/en/organization/0xorganization')
  })

  it('ignores a junk forwarded proto and uses the default scheme', async () => {
    process.env.TRUST_PROXY = 'true'
    createVocdoniApiClient.mockReturnValue({
      organizations: {
        get: vi.fn().mockResolvedValue({ address: '0xorganization', name: { en: 'Example Org' } }),
      },
      elections: {
        get: vi.fn(),
        list: vi.fn().mockResolvedValue({ processes: [], pagination: { currentPage: 1, lastPage: 1 } }),
      },
    })

    const result = await loadOrganizationPublicPageData({
      routeParams: { lang: 'en', address: '0xorganization' },
      headers: { 'x-forwarded-host': 'app.example.org', 'x-forwarded-proto': 'https://evil.example/?' },
    } as any)

    expect(result.meta.canonicalUrl).toBe('https://app.example.org/en/organization/0xorganization')
    expect(result.meta.canonicalUrl).not.toContain('evil.example')
  })

  it('omits public URLs when the first forwarded host is invalid', async () => {
    process.env.TRUST_PROXY = 'true'
    createVocdoniApiClient.mockReturnValue({
      organizations: {
        get: vi.fn().mockResolvedValue({ address: '0xorganization', name: { en: 'Example Org' } }),
      },
      elections: {
        get: vi.fn(),
        list: vi.fn().mockResolvedValue({ processes: [], pagination: { currentPage: 1, lastPage: 1 } }),
      },
    })

    const result = await loadOrganizationPublicPageData({
      routeParams: { lang: 'en', address: '0xorganization' },
      headers: { 'x-forwarded-host': '@evil.example', 'x-forwarded-proto': 'https' },
    } as any)

    expect(result.meta.canonicalUrl).toBeUndefined()
    expect(result.meta.alternates.every((alternate) => !alternate.href.includes('evil.example'))).toBe(true)
  })
})
