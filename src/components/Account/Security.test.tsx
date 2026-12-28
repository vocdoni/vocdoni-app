import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '~components/Auth/api'
import { render, screen, waitFor, within } from '~src/test-utils'
import { AccountSecurity } from './Security'

const bearedFetchMock = vi.fn()
const setSessionMock = vi.fn()

vi.mock('~components/Auth/useAuth', () => ({
  useAuth: () => ({ bearedFetch: bearedFetchMock, setSession: setSessionMock }),
}))

const passkey = {
  id: 'pk-1',
  name: 'Work laptop',
  createdAt: '2026-01-10T00:00:00Z',
  lastUsedAt: '0001-01-01T00:00:00Z',
}
const noFactor = { totp: false, totpDisabled: false, passkeys: [], recoveryCodesLeft: 0 }

const mockApi = (mfa: unknown, routes: Record<string, () => Promise<unknown>> = {}) =>
  bearedFetchMock.mockImplementation((path: string, params?: { method?: string }) => {
    if (path === 'users/me') return Promise.resolve({ id: 'u1', organizations: [], mfa })
    const route = routes[`${params?.method ?? 'GET'} ${path}`]
    return route ? route() : Promise.reject(new Error(`unexpected ${path}`))
  })

describe('AccountSecurity', () => {
  beforeEach(() => {
    bearedFetchMock.mockReset()
    setSessionMock.mockReset()
  })

  it('stays hidden while the server has no MFA configuration', async () => {
    mockApi(undefined)
    render(<AccountSecurity />)

    await waitFor(() => expect(bearedFetchMock).toHaveBeenCalledWith('users/me'))
    expect(screen.queryByText('Security')).toBeNull()
  })

  it('sets up the authenticator app and shows the recovery codes once', async () => {
    mockApi(noFactor, {
      'POST users/me/mfa/totp': () =>
        Promise.resolve({ secret: 'JBSWY3DPEHPK3PXP', uri: 'otpauth://totp/x?secret=JBSWY3DPEHPK3PXP' }),
      'POST users/me/mfa/totp/confirm': () =>
        Promise.resolve({ token: 'aal2', expirity: 'later', recoveryCodes: ['code-one', 'code-two'] }),
    })
    const user = userEvent.setup()
    render(<AccountSecurity />)

    await user.click(await screen.findByRole('button', { name: 'Set up' }))
    expect(await screen.findByText('JBSWY3DPEHPK3PXP')).toBeInTheDocument()
    await user.click(screen.getAllByRole('textbox')[0])
    await user.paste('123456')
    await user.keyboard('{Enter}')

    expect(await screen.findByText('code-one')).toBeInTheDocument()
    expect(bearedFetchMock).toHaveBeenCalledWith('users/me/mfa/totp/confirm', {
      method: 'POST',
      body: { code: '123456' },
    })
    expect(setSessionMock).toHaveBeenCalledWith({ token: 'aal2', expirity: 'later' })
    const done = screen.getByRole('button', { name: 'Done' })
    expect(done).toBeDisabled()
    await user.click(screen.getByText('I saved these codes'))
    expect(done).toBeEnabled()
  })

  it('removes a passkey after confirming', async () => {
    mockApi(
      { ...noFactor, totp: true, passkeys: [passkey], recoveryCodesLeft: 8 },
      { 'DELETE users/me/mfa/passkeys/pk-1': () => Promise.resolve({ token: 'next', expirity: 'later' }) }
    )
    const user = userEvent.setup()
    render(<AccountSecurity />)

    expect(await screen.findByText('Work laptop')).toBeInTheDocument()
    expect(screen.getByText(/Last used: never/)).toBeInTheDocument()
    expect(screen.getByText('8 codes left')).toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: 'Remove' })[1])
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Remove' }))

    await waitFor(() =>
      expect(bearedFetchMock).toHaveBeenCalledWith('users/me/mfa/passkeys/pk-1', { method: 'DELETE' })
    )
    expect(setSessionMock).toHaveBeenCalledWith({ token: 'next', expirity: 'later' })
  })

  it('shows a note instead of the controls when MFA is not configured', async () => {
    const unavailable = new ApiError({ error: 'not configured', code: 50306 }, { status: 503 } as Response)
    mockApi(noFactor, { 'POST users/me/mfa/totp': () => Promise.reject(unavailable) })
    const user = userEvent.setup()
    render(<AccountSecurity />)

    await user.click(await screen.findByRole('button', { name: 'Set up' }))

    expect(await screen.findByText(/Two-factor authentication is not available right now/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Set up' })).toBeNull()
  })
})
