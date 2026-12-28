import userEvent from '@testing-library/user-event'
import { Route, Routes as RRRoutes } from 'react-router'
import { LanguageRoutingContext } from '~i18n/LanguageRoutingContext'
import { createTestMemoryRouter, render, screen, TestMemoryRouter, TestRouterProvider, waitFor } from '~src/test-utils'
import { getAuthMock, setAuthMock } from '~src/test-utils-react-providers-mock'
import { AnalyticsEvents, OAUTH_CALLBACK_DONE_EVENT } from '~utils/analytics'
import { saveOAuthFlow, takeOAuthFlow } from './oauthFlow'
import OAuthCallback from './OAuthCallback'

const apiMock = vi.fn()
const bearedFetchMock = vi.fn()
const toastMock = vi.fn()
const rememberMock = vi.fn()
const invalidateMock = vi.fn()
const verifyCodeMock = vi.fn()

vi.mock('./api', async () => ({
  ...(await vi.importActual<typeof import('./api')>('./api')),
  api: (...a: unknown[]) => apiMock(...a),
}))
vi.mock('./mfa', async () => ({
  ...(await vi.importActual<typeof import('./mfa')>('./mfa')),
  verifyMFACode: (...a: unknown[]) => verifyCodeMock(...a),
}))
vi.mock('~components/Toast', async () => ({
  ...(await vi.importActual<typeof import('~components/Toast')>('~components/Toast')),
  useToast: () => toastMock,
}))
vi.mock('~components/Auth/useAuth', () => ({ useAuth: () => getAuthMock() }))
vi.mock('~utils/analytics', async () => ({
  ...(await vi.importActual<typeof import('~utils/analytics')>('~utils/analytics')),
  rememberSignupMethod: (m: string) => rememberMock(m),
}))
vi.mock('@tanstack/react-query', async () => ({
  ...(await vi.importActual<typeof import('@tanstack/react-query')>('@tanstack/react-query')),
  useQueryClient: () => ({ invalidateQueries: invalidateMock }),
}))

const flow = (over = {}) =>
  saveOAuthFlow({
    verifier: 'ver',
    intent: 'login',
    returnTo: '/admin',
    registeredTo: '/new',
    errorTo: '/account/signin',
    createdAt: Date.now(),
    ...over,
  })

const renderAt = (
  hash: string,
  { language, relocate }: { language?: string; relocate?: (url: string) => void } = {}
) => {
  window.history.replaceState(null, '', (language ? `/${language}` : '') + '/account/oauth/callback' + hash)
  const routes = (
    <TestMemoryRouter initialEntries={['/account/oauth/callback' + hash]}>
      <RRRoutes>
        <Route path='/account/oauth/callback' element={<OAuthCallback relocate={relocate} />} />
        {['/admin', '/new', '/account/signin', '/admin/profile'].map((p) => (
          <Route key={p} path={p} element={<div>at {p}</div>} />
        ))}
      </RRRoutes>
    </TestMemoryRouter>
  )
  return render(
    language ? (
      <LanguageRoutingContext.Provider value={{ language, setLanguage: vi.fn() }}>
        {routes}
      </LanguageRoutingContext.Provider>
    ) : (
      routes
    )
  )
}

// the events the callback hands to AnalyticsProvider in the done event
let sent: unknown[] = []
const collect = (e: Event) => sent.push(...((e as CustomEvent<unknown[]>).detail ?? []))

beforeEach(() => {
  sessionStorage.clear()
  localStorage.removeItem('vocdoni.signin.last')
  vi.clearAllMocks()
  setAuthMock({ setSession: vi.fn(), refreshAddresses: vi.fn(), bearer: 'jwt', bearedFetch: bearedFetchMock })
  sent = []
  window.addEventListener(OAUTH_CALLBACK_DONE_EVENT, collect)
})

afterEach(() => window.removeEventListener(OAUTH_CALLBACK_DONE_EVENT, collect))

describe('OAuthCallback', () => {
  it('signs in, scrubs the fragment and goes to returnTo', async () => {
    flow()
    const done = vi.fn()
    window.addEventListener(OAUTH_CALLBACK_DONE_EVENT, done)
    apiMock.mockResolvedValueOnce({ token: 't', expirity: 'e', registered: false, linked: false })
    renderAt('#code=abc')
    expect(window.location.hash).toBe('')
    await screen.findByText('at /admin')
    expect(apiMock.mock.calls[0][1].body).toEqual({ code: 'abc', codeVerifier: 'ver' })
    // login must not send a bearer
    expect(bearedFetchMock).not.toHaveBeenCalled()
    expect(getAuthMock().setSession).toHaveBeenCalledWith({ token: 't', expirity: 'e' })
    await waitFor(() => expect(done).toHaveBeenCalled())
    expect(sent).toContainEqual({ name: AnalyticsEvents.UserLoggedIn, props: { method: 'google' } })
    expect(localStorage.getItem('vocdoni.signin.last')).toBe('google')
    window.removeEventListener(OAUTH_CALLBACK_DONE_EVENT, done)
  })

  // the sinks start on the done event, and must see the target page's URL, not the callback's
  it('sends the done event only once a lazy target route has committed', async () => {
    flow()
    const done = vi.fn()
    window.addEventListener(OAUTH_CALLBACK_DONE_EVENT, done)
    apiMock.mockResolvedValueOnce({ token: 't', expirity: 'e', registered: false, linked: false })
    let load = () => {}
    const loaded = new Promise<void>((resolve) => (load = resolve))
    const router = createTestMemoryRouter(
      [
        { path: '/account/oauth/callback', element: <OAuthCallback /> },
        {
          path: '/admin',
          lazy: async () => {
            await loaded
            return { Component: () => <div>at /admin</div> }
          },
        },
      ],
      { initialEntries: ['/account/oauth/callback#code=abc'] }
    )
    window.history.replaceState(null, '', '/account/oauth/callback#code=abc')
    render(<TestRouterProvider router={router} />)

    await waitFor(() => expect(getAuthMock().setSession).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(router.state.location.pathname).toBe('/account/oauth/callback')
    expect(done).not.toHaveBeenCalled()

    load()
    await waitFor(() => expect(done).toHaveBeenCalled())
    expect(router.state.location.pathname).toBe('/admin')
    window.removeEventListener(OAUTH_CALLBACK_DONE_EVENT, done)
  })

  it('sends a new account to registeredTo', async () => {
    flow()
    apiMock.mockResolvedValueOnce({ token: 't', expirity: 'e', registered: true, linked: false })
    renderAt('#code=abc')
    await screen.findByText('at /new')
    expect(sent).toContainEqual({ name: AnalyticsEvents.AccountSignup, props: { method: 'google' } })
    expect(rememberMock).toHaveBeenCalledWith('google')
  })

  it('tells a user their existing account got Google attached', async () => {
    flow()
    apiMock.mockResolvedValueOnce({ token: 't', expirity: 'e', registered: false, linked: true })
    renderAt('#code=abc')
    await screen.findByText('at /admin')
    expect(toastMock).toHaveBeenCalledWith(expect.objectContaining({ status: 'info' }))
  })

  it('finishes a link flow via bearedFetch', async () => {
    flow({ intent: 'link', returnTo: '/admin/profile', errorTo: '/admin/profile' })
    // link uses bearedFetch (bearer header managed by auth context), not plain api
    bearedFetchMock.mockResolvedValueOnce({ token: 't2', expirity: 'e', registered: false, linked: false })
    renderAt('#code=abc')
    await screen.findByText('at /admin/profile')
    expect(bearedFetchMock).toHaveBeenCalledWith(
      expect.stringContaining('exchange'),
      expect.objectContaining({ method: 'POST', body: { code: 'abc', codeVerifier: 'ver' } })
    )
    expect(apiMock).not.toHaveBeenCalled()
    expect(invalidateMock).toHaveBeenCalled()
    expect(toastMock).toHaveBeenCalledWith(expect.objectContaining({ status: 'success' }))
    // a link is no sign-in
    expect(localStorage.getItem('vocdoni.signin.last')).toBeNull()
  })

  it('shows provider errors and goes back', async () => {
    flow()
    renderAt('#error=unverified_email')
    await screen.findByText('at /account/signin')
    expect(apiMock).not.toHaveBeenCalled()
    expect(toastMock).toHaveBeenCalledWith(expect.objectContaining({ status: 'error' }))
    expect(sent).toContainEqual({
      name: AnalyticsEvents.AuthFailed,
      props: { method: 'google', reason: 'unverified_email' },
    })
  })

  it('maps exchange errors', async () => {
    const { ApiError } = await import('./api')
    flow()
    apiMock.mockRejectedValueOnce(new ApiError({ error: 'x', code: 40906 }))
    renderAt('#code=abc')
    await screen.findByText('at /account/signin')
    expect(toastMock.mock.calls[0][0].description).toMatch(/Account page|link/i)
    expect(getAuthMock().setSession).not.toHaveBeenCalled()
    expect(localStorage.getItem('vocdoni.signin.last')).toBeNull()
  })

  // the server picks the callback's language; the flow's targets belong to the one it started in
  it('reloads into the language the flow started in, keeping the flow and the code', async () => {
    flow({ language: 'ca' })
    const relocate = vi.fn()
    renderAt('#code=abc', { language: 'en', relocate })
    await waitFor(() => expect(relocate).toHaveBeenCalledWith('/ca/account/oauth/callback#code=abc'))
    expect(apiMock).not.toHaveBeenCalled()
    expect(takeOAuthFlow()?.language).toBe('ca')
  })

  it('finishes in place after one reload even if the route language still differs', async () => {
    flow({ language: 'ca', relocated: true })
    const relocate = vi.fn()
    apiMock.mockResolvedValueOnce({ token: 't', expirity: 'e', registered: false, linked: false })
    renderAt('#code=abc', { language: 'en', relocate })
    await screen.findByText('at /admin')
    expect(relocate).not.toHaveBeenCalled()
  })

  it('finishes in place when the flow started in the same language', async () => {
    flow({ language: 'ca' })
    const relocate = vi.fn()
    apiMock.mockResolvedValueOnce({ token: 't', expirity: 'e', registered: false, linked: false })
    renderAt('#code=abc', { language: 'ca', relocate })
    await screen.findByText('at /admin')
    expect(relocate).not.toHaveBeenCalled()
  })

  // the user is sent back to sign in with a password, which must still land on the saved page
  it.each([
    ['a provider error', '#error=denied', undefined],
    ['link_required', '#code=abc', 40906],
  ])('leaves the saved page in place after %s', async (_, hash, code) => {
    const { ApiError } = await import('./api')
    localStorage.setItem('redirectTo', '/admin/processes')
    flow({ returnTo: '/admin/processes' })
    if (code) apiMock.mockRejectedValueOnce(new ApiError({ error: 'x', code }))
    renderAt(hash)
    await screen.findByText('at /account/signin')
    expect(localStorage.getItem('redirectTo')).toBe('/admin/processes')
  })

  it('stores no fallback route when a sign-in with nothing saved fails', async () => {
    localStorage.removeItem('redirectTo')
    flow({ returnTo: '/integrators' })
    renderAt('#error=denied')
    await screen.findByText('at /account/signin')
    expect(localStorage.getItem('redirectTo')).toBeNull()
  })

  it('clears the saved page once the sign-in succeeds', async () => {
    localStorage.setItem('redirectTo', '/admin/processes')
    flow({ returnTo: '/admin' })
    apiMock.mockResolvedValueOnce({ token: 't', expirity: 'e', registered: false, linked: false })
    renderAt('#code=abc')
    await screen.findByText('at /admin')
    expect(localStorage.getItem('redirectTo')).toBeNull()
  })

  it('leaves the saved page alone when a link flow fails', async () => {
    localStorage.removeItem('redirectTo')
    flow({ intent: 'link', returnTo: '/admin/profile', errorTo: '/admin/profile' })
    renderAt('#error=denied')
    await screen.findByText('at /admin/profile')
    expect(localStorage.getItem('redirectTo')).toBeNull()
  })

  it('treats a missing flow as expired for a logged-out user', async () => {
    renderAt('#code=abc')
    await screen.findByText('at /account/signin')
    expect(apiMock).not.toHaveBeenCalled()
    expect(toastMock).toHaveBeenCalledWith(expect.objectContaining({ status: 'error' }))
  })

  // a link flow that outlived its TTL at Google must not end silently with Google unlinked
  it('shows the expired error to a signed-in user returning with a code but no flow', async () => {
    setAuthMock({ isAuthenticated: true, setSession: vi.fn(), refreshAddresses: vi.fn(), bearedFetch: bearedFetchMock })
    flow({ intent: 'link', createdAt: Date.now() - 11 * 60_000 })
    renderAt('#code=abc')
    await screen.findByText('at /admin')
    expect(bearedFetchMock).not.toHaveBeenCalled()
    expect(toastMock).toHaveBeenCalledWith(expect.objectContaining({ status: 'error' }))
  })

  it('navigates to dashboard silently when no flow and already logged in', async () => {
    setAuthMock({ isAuthenticated: true, setSession: vi.fn(), refreshAddresses: vi.fn(), bearedFetch: bearedFetchMock })
    renderAt('')
    await screen.findByText('at /admin')
    expect(apiMock).not.toHaveBeenCalled()
    expect(bearedFetchMock).not.toHaveBeenCalled()
    expect(toastMock).not.toHaveBeenCalled()
  })

  describe('second factor', () => {
    const challenge = { mfaRequired: true, mfaToken: 'mt', methods: ['otp', 'recovery'], expiresAt: 'x' }

    const enterRecoveryCode = async (code: string) => {
      const user = userEvent.setup()
      await user.click(await screen.findByRole('button', { name: 'Use a recovery code' }))
      await user.type(screen.getByLabelText('Recovery code'), code)
      await user.click(screen.getByRole('button', { name: 'Verify' }))
    }

    it('asks for it before starting the session, then continues as usual', async () => {
      flow()
      apiMock.mockResolvedValueOnce(challenge)
      verifyCodeMock.mockResolvedValueOnce({ token: 't', expirity: 'e', registered: true })
      renderAt('#code=abc')

      await screen.findByText('Two-step verification')
      expect(getAuthMock().setSession).not.toHaveBeenCalled()

      await enterRecoveryCode('abcd-efgh')

      await screen.findByText('at /new')
      expect(verifyCodeMock).toHaveBeenCalledWith('mt', 'recovery', 'abcd-efgh')
      expect(getAuthMock().setSession).toHaveBeenCalledWith({ token: 't', expirity: 'e' })
      expect(localStorage.getItem('vocdoni.signin.last')).toBe('google')
    })

    it('sends the user back to sign in when the challenge expired', async () => {
      const { UnauthorizedApiError } = await import('./api')
      flow()
      apiMock.mockResolvedValueOnce(challenge)
      verifyCodeMock.mockRejectedValueOnce(new UnauthorizedApiError({ error: 'expired', code: 40168 }))
      renderAt('#code=abc')

      await enterRecoveryCode('abcd-efgh')

      await screen.findByText('at /account/signin')
      expect(toastMock).toHaveBeenCalledWith(expect.objectContaining({ status: 'error' }))
      expect(getAuthMock().setSession).not.toHaveBeenCalled()
    })

    it('points to support when no second factor is usable', async () => {
      const { ApiError } = await import('./api')
      flow()
      apiMock.mockRejectedValueOnce(new ApiError({ error: 'x', code: 40192 }))
      renderAt('#code=abc')
      await screen.findByText('at /account/signin')
      expect(toastMock.mock.calls[0][0].description).toMatch(/Contact support/)
    })
  })
})
