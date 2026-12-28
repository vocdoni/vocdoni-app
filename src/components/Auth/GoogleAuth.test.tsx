import userEvent from '@testing-library/user-event'
import { render, screen, TestMemoryRouter, waitFor } from '~src/test-utils'
import { AnalyticsEvents } from '~utils/analytics'
import GoogleAuth from './GoogleAuth'
import { OAUTH_ERROR_TOAST_ID } from './oauthToasts'

const trackEventMock = vi.fn()
const toastMock = vi.fn()
const startMock = vi.fn()

vi.mock('~components/AnalyticsProvider', () => ({ useAnalytics: () => ({ trackEvent: trackEventMock }) }))
vi.mock('~components/Toast', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~components/Toast')>()
  return { ...actual, useToast: () => toastMock }
})
vi.mock('./oauthFlow', () => ({ useStartOAuth: () => ({ start: startMock, pending: false }) }))

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
})

describe('GoogleAuth', () => {
  it('starts a login flow with the saved redirect first', async () => {
    localStorage.setItem('redirectTo', '/admin/processes')
    startMock.mockResolvedValueOnce(undefined)
    render(
      <TestMemoryRouter initialEntries={['/account/signin?x=1']}>
        <GoogleAuth successRoute='/admin' registeredRoute='/account/create-organization' />
      </TestMemoryRouter>
    )
    await userEvent.click(screen.getByRole('button'))
    expect(startMock).toHaveBeenCalledWith('login', {
      returnTo: '/admin/processes',
      registeredTo: '/account/create-organization',
      errorTo: '/account/signin?x=1',
    })
    // kept until the callback signs in: Back from Google must not lose it
    expect(localStorage.getItem('redirectTo')).toBe('/admin/processes')
  })

  it('falls back to the success route and keeps the redirect on failure', async () => {
    startMock.mockResolvedValueOnce(undefined)
    render(
      <TestMemoryRouter initialEntries={['/account/signin?x=1']}>
        <GoogleAuth successRoute='/admin' registeredRoute='/r' />
      </TestMemoryRouter>
    )
    await userEvent.click(screen.getByRole('button'))
    expect(startMock.mock.calls[0][1].returnTo).toBe('/admin')

    localStorage.setItem('redirectTo', '/admin/x')
    startMock.mockRejectedValueOnce(new Error('down'))
    await userEvent.click(screen.getByRole('button'))
    // the id makes a repeated failure update the open toast instead of stacking a copy
    await waitFor(() => expect(toastMock).toHaveBeenCalledWith(expect.objectContaining({ id: OAUTH_ERROR_TOAST_ID })))
    expect(localStorage.getItem('redirectTo')).toBe('/admin/x')
    expect(trackEventMock).toHaveBeenCalledWith({
      name: AnalyticsEvents.AuthFailed,
      props: { method: 'google', reason: 'oauth_error' },
    })
  })
})
