import userEvent from '@testing-library/user-event'
import i18n from 'i18next'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import LayoutAuth from '~elements/LayoutAuth'
import { act, createTestMemoryRouter, render, screen, TestRouterProvider, waitFor } from '~src/test-utils'
import { ApiError, UnauthorizedApiError } from './api'
import SignIn from './SignIn'

const loginMock = vi.fn()
const setSessionMock = vi.fn()
const verifyCodeMock = vi.fn()
const passkeySignInMock = vi.fn()

vi.mock('~components/Auth/useAuth', () => ({
  useAuth: () => ({ login: { mutateAsync: loginMock, reset: vi.fn() }, setSession: setSessionMock }),
}))

vi.mock('./mfa', async () => ({
  ...(await vi.importActual<typeof import('./mfa')>('./mfa')),
  verifyMFACode: (...args: unknown[]) => verifyCodeMock(...args),
  signInWithPasskey: () => passkeySignInMock(),
}))

vi.mock('~components/AnalyticsProvider', () => ({
  useAnalytics: () => ({ trackEvent: vi.fn() }),
}))

vi.mock('./GoogleAuth', () => ({ default: () => null }))

const renderSignIn = () => {
  const router = createTestMemoryRouter(
    [
      { path: '/account', element: <LayoutAuth />, children: [{ path: 'signin', element: <SignIn /> }] },
      { path: '/admin', element: <div>at dashboard</div> },
    ],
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
  setSessionMock.mockReset()
  verifyCodeMock.mockReset()
  passkeySignInMock.mockReset()
  localStorage.clear()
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

  describe('last used method', () => {
    const signIn = async () => {
      const user = userEvent.setup()
      renderSignIn()
      await user.type(document.querySelector<HTMLInputElement>('input[name="email"]')!, 'user@example.com')
      await user.type(document.querySelector<HTMLInputElement>('input[name="password"]')!, 'secret-password')
      await user.click(screen.getByRole('button', { name: 'signin' }))
    }

    it('shows no tag before any sign-in', () => {
      renderSignIn()
      expect(screen.queryByText('Last used')).not.toBeInTheDocument()
    })

    it('tags the password form when it was used last', () => {
      localStorage.setItem('vocdoni.signin.last', 'password')
      renderSignIn()
      expect(screen.getByText('Last used')).toBeInTheDocument()
    })

    it('remembers a password sign-in once it succeeds', async () => {
      loginMock.mockResolvedValueOnce(undefined)
      await signIn()
      await waitFor(() => expect(localStorage.getItem('vocdoni.signin.last')).toBe('password'))
    })

    it('leaves the stored method alone when the sign-in fails', async () => {
      localStorage.setItem('vocdoni.signin.last', 'google')
      loginMock.mockRejectedValueOnce(new Error('Invalid credentials'))
      await signIn()
      await screen.findByRole('alert')
      expect(localStorage.getItem('vocdoni.signin.last')).toBe('google')
    })
  })

  describe('second factor', () => {
    const challenge = {
      mfaRequired: true,
      mfaToken: 'challenge-token',
      methods: ['otp', 'recovery'],
      expiresAt: '2026-12-28T10:05:00Z',
    }

    const submitPassword = async (user: ReturnType<typeof userEvent.setup>) => {
      renderSignIn()
      await user.type(document.querySelector<HTMLInputElement>('input[name="email"]')!, 'user@example.com')
      await user.type(document.querySelector<HTMLInputElement>('input[name="password"]')!, 'secret-password')
      await user.click(screen.getByRole('button', { name: 'signin' }))
      await screen.findByText('Two-step verification')
    }

    const enterRecoveryCode = async (user: ReturnType<typeof userEvent.setup>, code: string) => {
      await user.click(screen.getByRole('button', { name: 'Use a recovery code' }))
      await user.type(screen.getByLabelText('Recovery code'), code)
      await user.click(screen.getByRole('button', { name: 'Verify' }))
    }

    it('asks for the second factor without starting a session', async () => {
      loginMock.mockResolvedValueOnce(challenge)
      const user = userEvent.setup()
      await submitPassword(user)
      expect(setSessionMock).not.toHaveBeenCalled()
      expect(localStorage.getItem('vocdoni.signin.last')).toBeNull()
    })

    it('signs in with the authenticator code', async () => {
      loginMock.mockResolvedValueOnce(challenge)
      verifyCodeMock.mockResolvedValueOnce({ token: 't', expirity: 'e' })
      const user = userEvent.setup()
      await submitPassword(user)

      await user.click(screen.getAllByRole('textbox')[0])
      await user.paste('123456')
      await user.keyboard('{Enter}')

      await screen.findByText('at dashboard')
      expect(verifyCodeMock).toHaveBeenCalledWith('challenge-token', 'otp', '123456')
      expect(setSessionMock).toHaveBeenCalledWith({ token: 't', expirity: 'e' })
      expect(localStorage.getItem('vocdoni.signin.last')).toBe('password')
    })

    it('shows a wrong code inline and lets the user try again', async () => {
      loginMock.mockResolvedValueOnce(challenge)
      verifyCodeMock.mockRejectedValueOnce(new UnauthorizedApiError({ error: 'wrong', code: 40186 }))
      const user = userEvent.setup()
      await submitPassword(user)

      await enterRecoveryCode(user, 'abcd-efgh')

      expect(await screen.findByRole('alert')).toHaveTextContent('That code is not valid')
      expect(verifyCodeMock).toHaveBeenCalledWith('challenge-token', 'recovery', 'abcd-efgh')
      expect(setSessionMock).not.toHaveBeenCalled()
    })

    it('warns how many recovery codes are left after using one', async () => {
      loginMock.mockResolvedValueOnce(challenge)
      verifyCodeMock.mockResolvedValueOnce({ token: 't', expirity: 'e', recoveryCodesLeft: 3 })
      const user = userEvent.setup()
      await submitPassword(user)

      await enterRecoveryCode(user, 'abcd-efgh')

      await screen.findByText('at dashboard')
      expect(await screen.findByText(/Recovery codes left: 3/)).toBeInTheDocument()
    })

    it('goes back to the first step when the challenge expired', async () => {
      loginMock.mockResolvedValueOnce(challenge)
      verifyCodeMock.mockRejectedValueOnce(new UnauthorizedApiError({ error: 'expired', code: 40168 }))
      const user = userEvent.setup()
      await submitPassword(user)

      await enterRecoveryCode(user, 'abcd-efgh')

      expect(await screen.findByRole('alert')).toHaveTextContent('The sign-in took too long')
      expect(screen.getByRole('button', { name: 'signin' })).toBeInTheDocument()
    })

    it('tells the user to wait when throttled', async () => {
      loginMock.mockResolvedValueOnce(challenge)
      const response = { status: 429, headers: new Headers({ 'Retry-After': '600' }) } as Response
      verifyCodeMock.mockRejectedValueOnce(new ApiError({ error: 'throttled', code: 40169 }, response))
      const user = userEvent.setup()
      await submitPassword(user)

      await enterRecoveryCode(user, 'abcd-efgh')

      expect(await screen.findByRole('alert')).toHaveTextContent('Try again in 10 min')
    })

    it('points to support when no second factor is usable', async () => {
      loginMock.mockRejectedValueOnce(new ApiError({ error: 'no factor', code: 40192 }, { status: 403 } as Response))
      const user = userEvent.setup()
      renderSignIn()
      await user.type(document.querySelector<HTMLInputElement>('input[name="email"]')!, 'user@example.com')
      await user.type(document.querySelector<HTMLInputElement>('input[name="password"]')!, 'secret-password')
      await user.click(screen.getByRole('button', { name: 'signin' }))

      expect(await screen.findByRole('alert')).toHaveTextContent('Contact support')
    })
  })

  describe('passkey sign-in', () => {
    afterEach(() => {
      delete (window as { PublicKeyCredential?: unknown }).PublicKeyCredential
    })

    it('is hidden when the browser has no passkeys', () => {
      renderSignIn()
      expect(screen.queryByRole('button', { name: 'Sign in with a passkey' })).not.toBeInTheDocument()
    })

    it('signs in and remembers the method', async () => {
      Object.assign(window, { PublicKeyCredential: function PublicKeyCredential() {} })
      passkeySignInMock.mockResolvedValueOnce({ token: 't', expirity: 'e' })
      const user = userEvent.setup()
      renderSignIn()

      await user.click(screen.getByRole('button', { name: 'Sign in with a passkey' }))

      await screen.findByText('at dashboard')
      expect(setSessionMock).toHaveBeenCalledWith({ token: 't', expirity: 'e' })
      expect(localStorage.getItem('vocdoni.signin.last')).toBe('passkey')
    })

    it('stays quiet when the user dismisses the prompt', async () => {
      Object.assign(window, { PublicKeyCredential: function PublicKeyCredential() {} })
      passkeySignInMock.mockRejectedValueOnce(new DOMException('dismissed', 'NotAllowedError'))
      const user = userEvent.setup()
      renderSignIn()

      await user.click(screen.getByRole('button', { name: 'Sign in with a passkey' }))

      await waitFor(() => expect(passkeySignInMock).toHaveBeenCalled())
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(setSessionMock).not.toHaveBeenCalled()
    })
  })
})
