import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { ReactNode } from 'react'
import { ApiError, UnauthorizedApiError } from '~components/Auth/api'
import { useProfile } from './account'

// Define mock functions before vi.mock (Vitest hoists vi.mock but not the variables)
const mockBearedFetch = vi.fn()
const mockRecordFailure = vi.fn()
const mockRecordSuccess = vi.fn()

// Mock the auth hook
vi.mock('~components/Auth/useAuth', () => ({
  useAuth: () => ({
    bearedFetch: mockBearedFetch,
  }),
}))

// Mock the connection toast hook
vi.mock('~components/Layout/ConnectionToast', () => ({
  useConnectionToast: () => ({
    recordFailure: mockRecordFailure,
    recordSuccess: mockRecordSuccess,
  }),
  ConnectionToastProvider: ({ children }: { children: ReactNode }) => children,
}))

describe('useProfile', () => {
  let queryClient: QueryClient

  beforeEach(() => {
    vi.clearAllMocks()

    queryClient = new QueryClient({
      defaultOptions: {
        queries: {
          gcTime: Infinity,
          retryDelay: 0,
        },
      },
    })
  })

  afterEach(() => {
    queryClient.clear()
  })

  function wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  }

  describe('successful query', () => {
    it('should fetch profile data successfully', async () => {
      const mockUser = {
        id: '1',
        email: 'test@example.com',
        firstName: 'Test',
        lastName: 'User',
        organizations: [],
      }

      mockBearedFetch.mockResolvedValue(mockUser)

      const { result } = renderHook(() => useProfile(), { wrapper })

      await waitFor(() => {
        expect(result.current.isSuccess).toBe(true)
      })

      expect(result.current.data).toEqual(mockUser)
      expect(mockBearedFetch).toHaveBeenCalledWith('users/me')
    })

    it('should call recordSuccess when query succeeds', async () => {
      mockBearedFetch.mockResolvedValue({ id: '1' })

      const { result } = renderHook(() => useProfile(), { wrapper })

      await waitFor(() => {
        expect(result.current.isSuccess).toBe(true)
      })

      expect(mockRecordSuccess).toHaveBeenCalled()
    })
  })

  describe('retries', () => {
    it.each([
      ['asks once for a 401', new UnauthorizedApiError({ error: 'no' }, { status: 401 } as Response), 1],
      ['asks once for a 403', new ApiError({ error: 'no' }, { status: 403 } as Response), 1],
      ['retries a 429 three times', new ApiError({ error: 'slow down' }, { status: 429 } as Response), 4],
      ['retries a 500 three times', new ApiError({ error: 'boom' }, { status: 500 } as Response), 4],
    ])('%s', async (_label, error, calls) => {
      mockBearedFetch.mockRejectedValue(error)
      const { result } = renderHook(() => useProfile(), { wrapper })

      await waitFor(() => expect(result.current.isError).toBe(true))
      expect(mockBearedFetch).toHaveBeenCalledTimes(calls)
    })
  })

  // The query gives up after its own retries; while the failure looks like lost
  // connectivity the hook keeps polling every 5s so the app recovers by itself.
  describe('connection recovery', () => {
    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    const failedProfile = async (error: Error) => {
      mockBearedFetch.mockRejectedValue(error)
      const hook = renderHook(() => useProfile(), { wrapper })
      await waitFor(() => expect(hook.result.current.isError).toBe(true))
      mockBearedFetch.mockClear()
      return hook
    }

    it('keeps retrying a network failure until the profile loads', async () => {
      const { result } = await failedProfile(new TypeError('Failed to fetch'))
      expect(mockRecordFailure).toHaveBeenCalled()

      mockBearedFetch.mockResolvedValue({ id: '1' })
      await act(() => vi.advanceTimersByTimeAsync(5_000))

      await waitFor(() => expect(result.current.isSuccess).toBe(true))
      expect(mockBearedFetch).toHaveBeenCalledTimes(1)
      expect(mockRecordSuccess).toHaveBeenCalled()

      // Recovered: the polling stops.
      await act(() => vi.advanceTimersByTimeAsync(15_000))
      expect(mockBearedFetch).toHaveBeenCalledTimes(1)
    })

    it.each([502, 503, 504])('keeps retrying while a gateway answers %i for a server that is down', async (status) => {
      const { result } = await failedProfile(new ApiError({ error: 'down' } as any, { status } as Response))
      expect(mockRecordFailure).toHaveBeenCalled()
      expect(mockRecordSuccess).not.toHaveBeenCalled()

      mockBearedFetch.mockResolvedValue({ id: '1' })
      await act(() => vi.advanceTimersByTimeAsync(5_000))

      await waitFor(() => expect(result.current.isSuccess).toBe(true))
      expect(mockRecordSuccess).toHaveBeenCalled()
    })

    it('keeps reporting the error, not a new load, while it retries', async () => {
      const { result } = await failedProfile(new ApiError({ error: 'down' } as any, { status: 503 } as Response))
      let answer = (_: unknown) => {}
      mockBearedFetch.mockReturnValue(new Promise((resolve) => (answer = resolve)))

      await act(() => vi.advanceTimersByTimeAsync(5_000))
      expect(result.current).toMatchObject({ isFetching: true, isLoading: false, isError: true })

      await act(async () => answer({ id: '1' }))
      await waitFor(() => expect(result.current).toMatchObject({ isSuccess: true, isError: false }))
    })

    it('reports a new load after an expired session', async () => {
      const { result } = await failedProfile(new UnauthorizedApiError(undefined, { status: 401 } as Response))
      mockBearedFetch.mockReturnValue(new Promise(() => {}))

      act(() => void result.current.refetch())
      await waitFor(() => expect(result.current).toMatchObject({ isLoading: true, isError: false }))
    })

    it('asks once per interval however many components read the profile', async () => {
      mockBearedFetch.mockRejectedValue(new TypeError('Failed to fetch'))
      const both = renderHook(() => [useProfile(), useProfile()], { wrapper })
      await waitFor(() => expect(both.result.current[0].isError).toBe(true))
      mockBearedFetch.mockClear()
      mockBearedFetch.mockResolvedValue({ id: '1' })

      await act(() => vi.advanceTimersByTimeAsync(5_000))

      await waitFor(() => expect(both.result.current[1].isSuccess).toBe(true))
      expect(mockBearedFetch).toHaveBeenCalledTimes(1)
    })

    it.each([404, 500])('does not poll for a %i, which the server actually answered', async (status) => {
      await failedProfile(new ApiError({ error: 'boom' } as any, { status } as Response))
      expect(mockRecordFailure).not.toHaveBeenCalled()
      expect(mockRecordSuccess).toHaveBeenCalled()

      await act(() => vi.advanceTimersByTimeAsync(15_000))
      expect(mockBearedFetch).not.toHaveBeenCalled()
    })

    it('does not poll for an expired session', async () => {
      await failedProfile(new UnauthorizedApiError({ error: 'Unauthorized' } as any, { status: 401 } as Response))

      await act(() => vi.advanceTimersByTimeAsync(15_000))
      expect(mockBearedFetch).not.toHaveBeenCalled()
    })

    it('stops polling once unmounted', async () => {
      const { unmount } = await failedProfile(new TypeError('Failed to fetch'))

      unmount()
      await act(() => vi.advanceTimersByTimeAsync(15_000))
      expect(mockBearedFetch).not.toHaveBeenCalled()
    })
  })
})
