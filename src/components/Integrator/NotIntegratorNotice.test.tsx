import { fireEvent, render, screen, waitFor } from '~src/test-utils'
import { setAuthMock, getAuthMock } from '~src/test-utils-react-providers-mock'

const provisionMutateAsync = vi.fn()
const selectOrganization = vi.fn()

vi.mock('~src/queries/account', () => ({
  useProfile: vi.fn(),
}))

vi.mock('~src/queries/integrators', () => ({
  useProvisionIntegratorOrganization: vi.fn(() => ({ mutateAsync: provisionMutateAsync, isPending: false })),
}))

// Capture the props ConfirmDialog is rendered with so we can assert the dialog is locked while
// provisioning (ESC + outside interaction disabled) without simulating Chakra's dismiss internals.
let confirmDialogProps: Record<string, any> = {}
vi.mock('~components/ui/ConfirmDialog', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~components/ui/ConfirmDialog')>()
  return {
    ...actual,
    ConfirmDialog: (props: any) => {
      confirmDialogProps = props
      return <actual.ConfirmDialog {...props} />
    },
  }
})

vi.mock('~components/Auth/useAuth', () => ({
  useAuth: () => getAuthMock(),
}))

vi.mock('~components/Auth/useAuthProvider', () => ({
  LocalStorageKeys: { SignerAddress: 'signerAddress' },
}))

vi.mock('~components/Dashboard/Shell/useSelectOrganization', () => ({
  useSelectOrganization: vi.fn(() => selectOrganization),
}))

vi.mock('~components/Dashboard/Shell/useOrganizationNames', () => ({
  useOrganizationNames: vi.fn(() => ({ data: {} })),
}))

import { useProfile } from '~src/queries/account'
import { useProvisionIntegratorOrganization } from '~src/queries/integrators'
import NotIntegratorNotice from './NotIntegratorNotice'

const mockProfile = (addresses: string[]) =>
  vi.mocked(useProfile).mockReturnValue({
    data: {
      organizations: addresses.map((address) => ({ role: 'admin', isIntegrator: false, organization: { address } })),
    },
  } as any)

describe('NotIntegratorNotice', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    // clearAllMocks resets call data but not implementations, so re-establish the default here to keep
    // the locking test's mockReturnValue(isPending: true) from leaking into any later test.
    vi.mocked(useProvisionIntegratorOrganization).mockReturnValue({
      mutateAsync: provisionMutateAsync,
      isPending: false,
    } as any)
  })

  it('asks for confirmation before creating and only provisions on confirm', async () => {
    mockProfile(['0xregular'])
    provisionMutateAsync.mockResolvedValue({ address: '0xnew' })

    const refreshAddressesMock = vi.fn()
    setAuthMock({ refreshAddresses: refreshAddressesMock })

    render(<NotIntegratorNotice />)

    fireEvent.click(screen.getByRole('button', { name: 'Create a free integrator account' }))

    // Confirmation dialog opens without provisioning yet.
    expect(await screen.findByText('Create a free integrator account?')).toBeInTheDocument()
    expect(provisionMutateAsync).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))

    await waitFor(() => expect(provisionMutateAsync).toHaveBeenCalledTimes(1))
    expect(localStorage.getItem('signerAddress')).toBe('0xnew')
    expect(refreshAddressesMock).toHaveBeenCalled()
  })

  it('does not provision when the confirmation is cancelled', async () => {
    mockProfile(['0xregular'])

    render(<NotIntegratorNotice />)

    fireEvent.click(screen.getByRole('button', { name: 'Create a free integrator account' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }))

    await waitFor(() => expect(screen.queryByText('Create a free integrator account?')).not.toBeInTheDocument())
    expect(provisionMutateAsync).not.toHaveBeenCalled()
  })

  it('offers switching to an existing org only when the user owns more than one', async () => {
    mockProfile(['0xa'])

    const { unmount } = render(<NotIntegratorNotice />)
    fireEvent.click(screen.getByRole('button', { name: 'Create a free integrator account' }))

    await screen.findByText('Create a free integrator account?')
    expect(screen.queryByText('Or switch to an existing organization')).not.toBeInTheDocument()
    unmount()

    mockProfile(['0xa', '0xb'])
    render(<NotIntegratorNotice />)
    fireEvent.click(screen.getByRole('button', { name: 'Create a free integrator account' }))

    expect(await screen.findByText('Or switch to an existing organization')).toBeInTheDocument()
  })

  it('locks the dialog and disables Cancel/switch actions while provisioning', async () => {
    mockProfile(['0xa', '0xb'])
    vi.mocked(useProvisionIntegratorOrganization).mockReturnValue({
      mutateAsync: provisionMutateAsync,
      isPending: true,
    } as any)

    render(<NotIntegratorNotice />)
    fireEvent.click(screen.getByRole('button', { name: 'Create a free integrator account' }))

    await screen.findByText('Create a free integrator account?')

    // Dialog can't be dismissed via ESC or outside interaction while the request is in-flight.
    expect(confirmDialogProps.closeOnEscape).toBe(false)
    expect(confirmDialogProps.closeOnInteractOutside).toBe(false)

    // Cancel and the switch-org buttons are disabled so the user can't bail mid-provision.
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    // Org names are mocked empty, so each switch button falls back to rendering its address as its label.
    expect(screen.getByRole('button', { name: '0xa' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '0xb' })).toBeDisabled()
  })
})
