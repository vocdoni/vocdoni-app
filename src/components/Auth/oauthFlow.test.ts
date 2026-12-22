import { act, renderHook } from '@testing-library/react'
import { createElement, type PropsWithChildren } from 'react'
import { LanguageRoutingContext } from '~i18n/LanguageRoutingContext'
import { ApiError, ErrorCode } from './api'
import {
  challengeOf,
  createVerifier,
  oauthErrorSlug,
  saveOAuthFlow,
  startOAuth,
  takeOAuthFlow,
  useStartOAuth,
} from './oauthFlow'

const fetchMock = vi.fn()

beforeEach(async () => {
  sessionStorage.clear()
  localStorage.clear()
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  const { configureApiBaseUrl } = await import('./api')
  configureApiBaseUrl('https://saas.test')
})

afterEach(() => vi.unstubAllGlobals())

const okJSON = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })

describe('oauthFlow', () => {
  it('derives the S256 challenge of RFC 7636', async () => {
    expect(await challengeOf('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'
    )
    expect(createVerifier()).toMatch(/^[A-Za-z0-9_-]{43}$/)
  })

  it('starts a login flow and keeps the verifier in this tab only', async () => {
    fetchMock.mockResolvedValueOnce(okJSON({ authorizationURL: 'https://accounts.google.com/o?x=1' }))
    const leave = vi.fn()
    await startOAuth(
      'login',
      { returnTo: '/admin', registeredTo: '/account/create-organization', errorTo: '/account/signin' },
      { leave }
    )

    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toMatch(/^https:\/\/saas\.test\/oauth\/google\/start\?/)
    expect(init.method).toBe('POST')
    expect((init.headers as Headers).has('Authorization')).toBe(false)
    const { codeChallenge } = JSON.parse(init.body as string)
    const flow = takeOAuthFlow()
    expect(flow?.intent).toBe('login')
    expect(await challengeOf(flow!.verifier)).toBe(codeChallenge)
    expect(leave).toHaveBeenCalledWith('https://accounts.google.com/o?x=1')
    // jsdom's localStorage exposes its API methods as own enumerable properties; filter them out
    const lsApi = new Set(['getItem', 'setItem', 'removeItem', 'clear', 'key', 'length'])
    expect(Object.keys(localStorage).filter((k) => k !== 'i18nextLng' && !lsApi.has(k))).toEqual([])
  })

  it('sends the bearer on a link flow', async () => {
    fetchMock.mockResolvedValueOnce(okJSON({ authorizationURL: 'https://idp/' }))
    await startOAuth(
      'link',
      { returnTo: '/admin/profile', registeredTo: '/admin/profile', errorTo: '/admin/profile' },
      { bearer: 'jwt', leave: vi.fn() }
    )
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toMatch(/\/auth\/oauth\/google\/start\?/)
    expect((init.headers as Headers).get('Authorization')).toBe('Bearer jwt')
  })

  it('drops the flow when start fails', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: 'x', code: 50305 }), { status: 503 }))
    await expect(
      startOAuth('login', { returnTo: '/', registeredTo: '/', errorTo: '/' }, { leave: vi.fn() })
    ).rejects.toBeInstanceOf(ApiError)
    expect(takeOAuthFlow()).toBeNull()
  })

  it('takes a flow once and expires it', () => {
    saveOAuthFlow({
      verifier: 'v',
      intent: 'login',
      returnTo: '/',
      registeredTo: '/',
      errorTo: '/',
      createdAt: Date.now(),
    })
    expect(takeOAuthFlow()?.verifier).toBe('v')
    expect(takeOAuthFlow()).toBeNull()
    saveOAuthFlow({
      verifier: 'v',
      intent: 'login',
      returnTo: '/',
      registeredTo: '/',
      errorTo: '/',
      createdAt: Date.now() - 11 * 60_000,
    })
    expect(takeOAuthFlow()).toBeNull()
    sessionStorage.setItem('vocdoni.oauth.flow', '{bad')
    expect(takeOAuthFlow()).toBeNull()
  })

  it('returns null from takeOAuthFlow when storage access is blocked', () => {
    vi.spyOn(sessionStorage, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError')
    })
    expect(takeOAuthFlow()).toBeNull()
    vi.restoreAllMocks()
  })

  it('propagates the error from saveOAuthFlow when storage is blocked', () => {
    // Replace sessionStorage via stubGlobal (cleaned up by afterEach's unstubAllGlobals)
    // so the spy doesn't affect jsdom's internal storage calls.
    vi.stubGlobal('sessionStorage', {
      setItem: () => {
        throw new DOMException('Blocked', 'SecurityError')
      },
      getItem: () => null,
      removeItem: () => {},
      clear: () => {},
    })
    expect(() =>
      saveOAuthFlow({ verifier: 'v', intent: 'login', returnTo: '/', registeredTo: '/', errorTo: '/', createdAt: 0 })
    ).toThrow()
  })

  // the backend returns to the unprefixed callback, so the flow keeps the language it started in
  it('stores the route language with the flow', async () => {
    fetchMock.mockResolvedValueOnce(okJSON({ authorizationURL: 'https://idp/' }))
    const wrapper = ({ children }: PropsWithChildren) =>
      createElement(LanguageRoutingContext.Provider, { value: { language: 'ca', setLanguage: vi.fn() } }, children)
    const { result } = renderHook(() => useStartOAuth(vi.fn()), { wrapper })
    await act(() => result.current.start('login', { returnTo: '/admin', registeredTo: '/new', errorTo: '/' }))
    expect(takeOAuthFlow()?.language).toBe('ca')
  })

  it('maps exchange errors to toast slugs', () => {
    const err = (code: number) => new ApiError({ error: 'x', code })
    expect(oauthErrorSlug(err(ErrorCode.AuthenticationRequired))).toBe('expired')
    expect(oauthErrorSlug(err(ErrorCode.OAuthLinkRequired))).toBe('link_required')
    expect(oauthErrorSlug(err(ErrorCode.OAuthEmailMismatch))).toBe('email_mismatch')
    expect(oauthErrorSlug(err(ErrorCode.ProviderAlreadyLinkedToAnotherAccount))).toBe('already_linked')
    expect(oauthErrorSlug(err(ErrorCode.ProviderAlreadyLinkedToThisAccount))).toBe('already_linked_self')
    expect(oauthErrorSlug(err(ErrorCode.Maintenance))).toBe('maintenance')
    expect(oauthErrorSlug(new Error('network'))).toBe('server')
  })
})
