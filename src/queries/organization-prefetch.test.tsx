import { renderHook, waitFor } from '@testing-library/react'
import { AllProviders, createTestQueryClient } from '~src/test-utils'
import { getAuthMock, setAuthMock, setReactProvidersMock } from '~src/test-utils-react-providers-mock'
import { usePrefetchOrganization } from './organization'

vi.mock('~components/Auth/useAuth', () => ({
  useAuth: () => getAuthMock(),
}))

const getOrganization = vi.fn()
vi.mock('~src/providers/ApiClientProvider', async () => {
  const { ClientProvider } =
    await vi.importActual<typeof import('@vocdoni/react-providers')>('@vocdoni/react-providers')
  return {
    ApiClientProvider: ({ children }: { children: React.ReactNode }) => (
      <ClientProvider apiUrl='http://test.local'>{children}</ClientProvider>
    ),
    AUTH_STORAGE_KEY: 'auth',
    useApiClient: () => ({ client: { organizations: { get: getOrganization } } }),
  }
})

vi.mock('@vocdoni/react-components', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vocdoni/react-components')>()
  const { getReactProvidersMock } = await import('~src/test-utils-react-providers-mock')
  return { ...actual, ...getReactProvidersMock() }
})

describe('usePrefetchOrganization', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getOrganization.mockResolvedValue({ address: '0xstored' })
  })

  it('starts the organization read into the shared cache entry', async () => {
    const queryClient = createTestQueryClient()

    renderHook(() => usePrefetchOrganization('0xstored'), {
      wrapper: ({ children }) => <AllProviders queryClient={queryClient}>{children}</AllProviders>,
    })

    await waitFor(() => expect(queryClient.getQueryData(['organization', '0xstored'])).toEqual({ address: '0xstored' }))
    expect(getOrganization).toHaveBeenCalledWith('0xstored')
  })

  it('fetches nothing without an address', () => {
    renderHook(() => usePrefetchOrganization(undefined), { wrapper: AllProviders })

    expect(getOrganization).not.toHaveBeenCalled()
  })
})
