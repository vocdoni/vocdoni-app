import userEvent from '@testing-library/user-event'
import i18n from 'i18next'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import LayoutAuth from '~elements/LayoutAuth'
import { act, createTestMemoryRouter, render, screen, TestRouterProvider, waitFor } from '~src/test-utils'
import { ApiError, UnauthorizedApiError } from './api'
import SignIn from './SignIn'

const loginMock = vi.fn()

vi.mock('~components/Auth/useAuth', () => ({
  useAuth: () => ({ login: { mutateAsync: loginMock, reset: vi.fn() } }),
}))

vi.mock('~components/AnalyticsProvider', () => ({
  useAnalytics: () => ({ trackEvent: vi.fn() }),
}))

vi.mock('./GoogleAuth', () => ({ default: () => null }))

const renderSignIn = () => {
  const router = createTestMemoryRouter(
    [{ path: '/account', element: <LayoutAuth />, children: [{ path: 'signin', element: <SignIn /> }] }],
    { initialEntries: ['/account/signin'] }
  )
  return render(<TestRouterProvider router={router} />)
}

const switchLanguage = (language: string) =>
  act(async () => {
    await i18n.changeLanguage(language)
  })

beforeEach(() => {
  loginMock.mockReset()
  i18n.addResources('en', 'common', { signin_title: 'Welcome' })
  i18n.addResources('es', 'common', { signin_title: 'Bienvenido' })
})

afterEach(async () => {
  // Still-mounted screens are subscribed to i18next, so the reset re-renders them.
  await switchLanguage('en')
})

describe('SignIn', () => {
  it('keeps the layout title in the active language', async () => {
    renderSignIn()
    expect(screen.getByRole('heading', { name: 'Welcome' })).toBeInTheDocument()

    await switchLanguage('es')

    expect(screen.getByRole('heading', { name: 'Bienvenido' })).toBeInTheDocument()
  })

  // WCAG 2.5.8: a lone link under the password field needs a 24px target (sizes.6 = 1.5rem).
  it('gives the forgot-password link a minimum hit area of the 24px spacing token', () => {
    renderSignIn()

    expect(screen.getByRole('link', { name: 'forgot_password_title' })).toHaveStyle({
      minHeight: 'var(--chakra-sizes-6)',
    })
  })

  it('sets password-manager autocomplete attributes on email and password fields', () => {
    renderSignIn()

    expect(document.querySelector<HTMLInputElement>('input[name="email"]')).toHaveAttribute('autocomplete', 'email')
    expect(document.querySelector<HTMLInputElement>('input[name="password"]')).toHaveAttribute(
      'autocomplete',
      'current-password'
    )
  })

  it('shows an inline error alert on failed sign-in and clears it when editing the form', async () => {
    loginMock.mockRejectedValueOnce(new Error('Invalid credentials'))
    const user = userEvent.setup()
    renderSignIn()

    await user.type(document.querySelector<HTMLInputElement>('input[name="email"]')!, 'user@example.com')
    await user.type(document.querySelector<HTMLInputElement>('input[name="password"]')!, 'wrong-password')
    await user.click(screen.getByRole('button', { name: 'signin' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Invalid credentials')

    await user.type(document.querySelector<HTMLInputElement>('input[name="password"]')!, '1')
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
  })

  it.each([
    [
      'our own words for a wrong email or password',
      new UnauthorizedApiError({ error: 'invalid login credentials' }, { status: 401 } as Response),
      'Wrong email or password',
    ],
    ['the reason the API gives for the rest', new ApiError({ error: 'Down for maintenance' }), 'Down for maintenance'],
  ])('shows %s', async (_, error, text) => {
    loginMock.mockRejectedValueOnce(error)
    const user = userEvent.setup()
    renderSignIn()

    await user.type(document.querySelector<HTMLInputElement>('input[name="email"]')!, 'user@example.com')
    await user.type(document.querySelector<HTMLInputElement>('input[name="password"]')!, 'wrong-password')
    await user.click(screen.getByRole('button', { name: 'signin' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(text)
  })

  it('keeps the wrong email or password alert in the active language', async () => {
    i18n.addResources('es', 'common', { signin_invalid_credentials: 'Correo o contraseña incorrectos' })
    loginMock.mockRejectedValueOnce(
      new UnauthorizedApiError({ error: 'invalid login credentials' }, { status: 401 } as Response)
    )
    const user = userEvent.setup()
    renderSignIn()

    await user.type(document.querySelector<HTMLInputElement>('input[name="email"]')!, 'user@example.com')
    await user.type(document.querySelector<HTMLInputElement>('input[name="password"]')!, 'wrong-password')
    await user.click(screen.getByRole('button', { name: 'signin' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong email or password')

    await switchLanguage('es')

    expect(screen.getByRole('alert')).toHaveTextContent('Correo o contraseña incorrectos')
  })
})
