import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '~src/test-utils'
import { ApiError, UnauthorizedApiError } from './api'
import { isStepUpCancelled, StepUpProvider, useStepUp } from './StepUp'

const bearedFetchMock = vi.fn()
const setSessionMock = vi.fn()
const logoutMock = vi.fn()

vi.mock('~components/Auth/useAuth', () => ({
  useAuth: () => ({ bearedFetch: bearedFetchMock, setSession: setSessionMock, logout: logoutMock }),
}))

const withTotp = { totp: true, totpDisabled: false, passkeys: [], recoveryCodesLeft: 10 }
const unauthorized = { status: 401 } as Response
const stepUpRequired = () => new UnauthorizedApiError({ error: 'step-up required', code: 40194 }, unauthorized)

const mockApi = (mfa: unknown) =>
  bearedFetchMock.mockImplementation((path: string) => {
    if (path === 'users/me') return Promise.resolve({ id: 'u1', organizations: [], mfa })
    if (path === 'auth/stepup') return Promise.resolve({ token: 'fresh', expirity: 'later' })
    return Promise.reject(new Error(`unexpected ${path}`))
  })

const Sensitive = ({ call }: { call: () => Promise<string> }) => {
  const withStepUp = useStepUp()
  const [result, setResult] = useState('')
  const run = () =>
    withStepUp(call).then(setResult, (error) => setResult(isStepUpCancelled(error) ? 'cancelled' : 'failed'))
  return (
    <>
      <button onClick={run}>change</button>
      <output>{result}</output>
    </>
  )
}

const renderSensitive = (call: () => Promise<string>) =>
  render(
    <StepUpProvider>
      <Sensitive call={call} />
    </StepUpProvider>
  )

describe('StepUpProvider', () => {
  beforeEach(() => {
    bearedFetchMock.mockReset()
    setSessionMock.mockReset()
    logoutMock.mockReset()
  })

  it('verifies the second factor, sets the new session and retries the change once', async () => {
    mockApi(withTotp)
    const call = vi.fn().mockRejectedValueOnce(stepUpRequired()).mockResolvedValueOnce('done')
    const user = userEvent.setup()
    renderSensitive(call)

    await user.click(screen.getByRole('button', { name: 'change' }))
    await screen.findByText('Confirm it is you')
    await user.click(screen.getAllByRole('textbox')[0])
    // A full code submits by itself; an extra Enter would press the change button again once focus returns to it.
    await user.paste('123456')

    await screen.findByText('done')
    expect(bearedFetchMock).toHaveBeenCalledWith('auth/stepup', {
      method: 'POST',
      body: { method: 'otp', code: '123456' },
    })
    expect(setSessionMock).toHaveBeenCalledWith({ token: 'fresh', expirity: 'later' })
    expect(call).toHaveBeenCalledTimes(2)
  })

  it('rejects as cancelled when the dialog is closed', async () => {
    mockApi(withTotp)
    const call = vi.fn().mockRejectedValue(stepUpRequired())
    const user = userEvent.setup()
    renderSensitive(call)

    await user.click(screen.getByRole('button', { name: 'change' }))
    await screen.findByText('Confirm it is you')
    await user.keyboard('{Escape}')

    await screen.findByText('cancelled')
    expect(call).toHaveBeenCalledTimes(1)
  })

  it('offers a new sign-in to an account without a second factor', async () => {
    mockApi({ totp: false, totpDisabled: false, passkeys: [], recoveryCodesLeft: 0 })
    const call = vi.fn().mockRejectedValue(stepUpRequired())
    const user = userEvent.setup()
    renderSensitive(call)

    await user.click(screen.getByRole('button', { name: 'change' }))
    await user.click(await screen.findByRole('button', { name: 'Sign in again' }))

    await screen.findByText('cancelled')
    expect(logoutMock).toHaveBeenCalled()
  })

  it('passes other errors through without asking', async () => {
    const call = vi.fn().mockRejectedValue(new ApiError({ error: 'boom', code: 50000 }))
    const user = userEvent.setup()
    renderSensitive(call)

    await user.click(screen.getByRole('button', { name: 'change' }))

    await screen.findByText('failed')
    expect(screen.queryByText('Confirm it is you')).toBeNull()
    expect(bearedFetchMock).not.toHaveBeenCalled()
  })
})
