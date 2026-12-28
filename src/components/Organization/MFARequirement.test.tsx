import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, TestMemoryRouter, waitFor, within } from '~src/test-utils'
import { MFARequirement } from './MFARequirement'

const bearedFetchMock = vi.fn()

vi.mock('~components/Auth/useAuth', () => ({
  useAuth: () => ({ bearedFetch: bearedFetchMock, currentAddress: '0x123' }),
}))

const withTotp = { totp: true, totpDisabled: false, passkeys: [], recoveryCodesLeft: 10 }
const member = (id: number, mfaEnabled: boolean) => ({
  info: { id, email: `m${id}@example.com`, firstName: 'M', lastName: String(id) },
  role: 'viewer',
  mfaEnabled,
})

const mockApi = (role: string, mfa: unknown = withTotp) =>
  bearedFetchMock.mockImplementation((path: string) => {
    if (path === 'users/me') {
      return Promise.resolve({ id: 'u1', mfa, organizations: [{ role, organization: { address: '0x123' } }] })
    }
    if (path === 'organizations/0x123/users') {
      return Promise.resolve({ users: [member(1, true), member(2, false), member(3, false)] })
    }
    if (path === 'organizations/0x123/mfa') return Promise.resolve({ required: true })
    return Promise.reject(new Error(`unexpected ${path}`))
  })

const renderRequirement = () =>
  render(
    <TestMemoryRouter>
      <MFARequirement />
    </TestMemoryRouter>
  )

describe('MFARequirement', () => {
  beforeEach(() => {
    bearedFetchMock.mockReset()
  })

  it('tells the admin how many members have no second factor before requiring it', async () => {
    mockApi('admin')
    const user = userEvent.setup()
    renderRequirement()

    await user.click(await screen.findByLabelText('Require two-factor authentication for all members'))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/2 members have no second factor yet/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Require' }))

    await waitFor(() =>
      expect(bearedFetchMock).toHaveBeenCalledWith('organizations/0x123/mfa', {
        method: 'PUT',
        body: { required: true },
      })
    )
  })

  it('asks an admin without a factor to set one up first', async () => {
    mockApi('admin', { ...withTotp, totp: false })
    renderRequirement()

    expect(await screen.findByText('Set up two-factor authentication on your own account first.')).toBeInTheDocument()
    expect(screen.getByLabelText('Require two-factor authentication for all members')).toBeDisabled()
  })

  it('stays hidden from members who are not admins', async () => {
    mockApi('manager')
    renderRequirement()

    await waitFor(() => expect(bearedFetchMock).toHaveBeenCalledWith('users/me'))
    expect(screen.queryByText('Two-factor authentication')).toBeNull()
  })
})
