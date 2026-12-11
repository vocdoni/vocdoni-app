import { Route, Routes as RRRoutes } from 'react-router'
import { render, screen, TestMemoryRouter, waitFor } from '~src/test-utils'
import { getAuthMock, setAuthMock } from '~src/test-utils-react-providers-mock'
import { AnalyticsEvents, OAUTH_CALLBACK_DONE_EVENT } from '~utils/analytics'
import { saveOAuthFlow } from './oauthFlow'
import OAuthCallback from './OAuthCallback'

const apiMock = vi.fn()
const toastMock = vi.fn()
const rememberMock = vi.fn()
const invalidateMock = vi.fn()

vi.mock('./api', async () => ({
  ...(await vi.importActual<typeof import('./api')>('./api')),
  api: (...a: unknown[]) => apiMock(...a),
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

const renderAt = (hash: string) => {
  window.history.replaceState(null, '', '/account/oauth/callback' + hash)
  return render(
    <TestMemoryRouter initialEntries={['/account/oauth/callback' + hash]}>
      <RRRoutes>
        <Route path='/account/oauth/callback' element={<OAuthCallback />} />
        {['/admin', '/new', '/account/signin', '/admin/profile'].map((p) => (
          <Route key={p} path={p} element={<div>at {p}</div>} />
        ))}
      </RRRoutes>
    </TestMemoryRouter>
  )
}

// the events the callback hands to AnalyticsProvider in the done event
let sent: unknown[] = []
const collect = (e: Event) => sent.push(...((e as CustomEvent<unknown[]>).detail ?? []))

beforeEach(() => {
  sessionStorage.clear()
  vi.clearAllMocks()
  setAuthMock({ setSession: vi.fn(), refreshAddresses: vi.fn(), bearer: 'jwt' })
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
    expect((apiMock.mock.calls[0][1].headers as Headers | undefined)?.has('Authorization') ?? false).toBe(false)
    expect(getAuthMock().setSession).toHaveBeenCalledWith({ token: 't', expirity: 'e' })
    await waitFor(() => expect(done).toHaveBeenCalled())
    expect(sent).toContainEqual({ name: AnalyticsEvents.UserLoggedIn, props: { method: 'google' } })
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

  it('finishes a link flow with the bearer', async () => {
    flow({ intent: 'link', returnTo: '/admin/profile', errorTo: '/admin/profile' })
    apiMock.mockResolvedValueOnce({ token: 't2', expirity: 'e', registered: false, linked: false })
    renderAt('#code=abc')
    await screen.findByText('at /admin/profile')
    expect((apiMock.mock.calls[0][1].headers as Headers).get('Authorization')).toBe('Bearer jwt')
    expect(invalidateMock).toHaveBeenCalled()
    expect(toastMock).toHaveBeenCalledWith(expect.objectContaining({ status: 'success' }))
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
  })

  it('treats a missing flow (another tab, or a reload) as expired', async () => {
    renderAt('#code=abc')
    await screen.findByText('at /account/signin')
    expect(apiMock).not.toHaveBeenCalled()
  })
})
