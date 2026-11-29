import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, renderHook, waitFor } from '@testing-library/react'
import { ReactNode } from 'react'
import { ApiError, UnauthorizedApiError } from '~components/Auth/api'
import { isConnectionIssue, useProfile, useProfileConnectionMonitor } from './account'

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

const MonitorMount = () => {
  useProfileConnectionMonitor({
    recordFailure: mockRecordFailure,
    recordSuccess: mockRecordSuccess,
  })
  return null
}

describe('isConnectionIssue', () => {
  it('treats native network errors and missing-response ApiErrors as connection issues', () => {
    expect(isConnectionIssue(new TypeError('Failed to fetch'))).toBe(true)
    expect(isConnectionIssue(new Error('NetworkError'))).toBe(true)
    expect(isConnectionIssue(new ApiError({ error: 'network' }))).toBe(true)
  })

  it.each([502, 503, 504])('treats HTTP %i as a connection issue', (status) => {
    expect(isConnectionIssue(new ApiError({ error: 'gateway error' }, { status } as Response))).toBe(true)
  })

  it.each([400, 401, 403, 404, 500])('does not treat HTTP %i as a connection issue', (status) => {
    expect(isConnectionIssue(new ApiError({ error: 'api error' }, { status } as Response))).toBe(false)
  })

  it('does not treat UnauthorizedApiError as a connection issue', () => {
    expect(isConnectionIssue(new UnauthorizedApiError({ error: 'Unauthorized' }, { status: 401 } as Response))).toBe(
      false
    )
  })
})

describe('useProfile and useProfileConnectionMonitor', () => {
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
    return (
      <QueryClientProvider client={queryClient}>
        <MonitorMount />
        {children}
      </QueryClientProvider>
    )
  }

  describe('successful query', () => {
    it('fetches profile data successfully', async () => {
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

    it('calls recordSuccess when query succeeds', async () => {
      mockBearedFetch.mockResolvedValue({ id: '1' })

      const { result } = renderHook(() => useProfile(), { wrapper })

      await waitFor(() => {
        expect(result.current.isSuccess).toBe(true)
      })

      expect(mockRecordSuccess).toHaveBeenCalled()
    })
  })

  // The query gives up after its own retries; while the failure looks like lost
  // connectivity the centralized monitor keeps polling every 5s so the app recovers by itself.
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
      expect(mockRecordFailure).toHaveBeenCalledTimes(1)

      mockBearedFetch.mockResolvedValue({ id: '1' })
      await act(() => vi.advanceTimersByTimeAsync(5_000))

      await waitFor(() => expect(result.current.isSuccess).toBe(true))
      expect(mockBearedFetch).toHaveBeenCalledTimes(1)
      expect(mockRecordSuccess).toHaveBeenCalled()

      // Recovered: the polling stops.
      await act(() => vi.advanceTimersByTimeAsync(15_000))
      expect(mockBearedFetch).toHaveBeenCalledTimes(1)
    })

    it.each([502, 503, 504])('records failure and polls on HTTP %i until recovery', async (status) => {
      const { result } = await failedProfile(new ApiError({ error: 'gateway error' }, { status } as Response))
      expect(mockRecordFailure).toHaveBeenCalledTimes(1)

      mockBearedFetch.mockResolvedValue({ id: '1' })
      await act(() => vi.advanceTimersByTimeAsync(5_000))

      await waitFor(() => expect(result.current.isSuccess).toBe(true))
      expect(mockBearedFetch).toHaveBeenCalledTimes(1)
      expect(mockRecordSuccess).toHaveBeenCalled()
    })

    it('does not record failure or poll on HTTP 404', async () => {
      await failedProfile(new ApiError({ error: 'not found' }, { status: 404 } as Response))
      expect(mockRecordFailure).not.toHaveBeenCalled()
      expect(mockRecordSuccess).toHaveBeenCalled()

      await act(() => vi.advanceTimersByTimeAsync(15_000))
      expect(mockBearedFetch).not.toHaveBeenCalled()
    })

    it('does not poll for errors the server actually answered (HTTP 500)', async () => {
      await failedProfile(new ApiError({ error: 'boom' }, { status: 500 } as Response))
      expect(mockRecordFailure).not.toHaveBeenCalled()
      expect(mockRecordSuccess).toHaveBeenCalled()

      await act(() => vi.advanceTimersByTimeAsync(15_000))
      expect(mockBearedFetch).not.toHaveBeenCalled()
    })

    it('does not poll for an expired session (HTTP 401)', async () => {
      await failedProfile(new UnauthorizedApiError({ error: 'Unauthorized' }, { status: 401 } as Response))
      expect(mockRecordFailure).not.toHaveBeenCalled()
      expect(mockRecordSuccess).toHaveBeenCalled()

      await act(() => vi.advanceTimersByTimeAsync(15_000))
      expect(mockBearedFetch).not.toHaveBeenCalled()
    })

    it('runs only a single retry interval when many components mount useProfile()', async () => {
      const setIntervalSpy = vi.spyOn(globalThis, 'setInterval')
      mockBearedFetch.mockRejectedValue(new TypeError('Failed to fetch'))

      const ProfileConsumer = () => {
        useProfile()
        return null
      }

      render(
        <QueryClientProvider client={queryClient}>
          <MonitorMount />
          <ProfileConsumer />
          <ProfileConsumer />
          <ProfileConsumer />
          <ProfileConsumer />
          <ProfileConsumer />
        </QueryClientProvider>
      )

      await waitFor(() => expect(mockRecordFailure).toHaveBeenCalledTimes(1))
      // Only one 5s polling timer should have been created across all 5 consumers.
      const retryIntervals = setIntervalSpy.mock.calls.filter(([, delay]) => delay === 5_000)
      expect(retryIntervals).toHaveLength(1)

      mockBearedFetch.mockClear()
      mockBearedFetch.mockResolvedValue({ id: '1' })

      await act(() => vi.advanceTimersByTimeAsync(5_000))
      await waitFor(() => expect(mockRecordSuccess).toHaveBeenCalledTimes(1))
      expect(mockBearedFetch).toHaveBeenCalledTimes(1)

      setIntervalSpy.mockRestore()
    })

    it('skips overlapping refetches when a previous retry is still in flight', async () => {
      const { result } = await failedProfile(new TypeError('Failed to fetch'))
      expect(mockRecordFailure).toHaveBeenCalledTimes(1)

      // Next retry stays pending across multiple 5s ticks
      let resolveFetch!: (value: { id: string }) => void
      mockBearedFetch.mockImplementation(
        () =>
          new Promise<{ id: string }>((resolve) => {
            resolveFetch = resolve
          })
      )

      // First tick triggers a single refetch
      await act(() => vi.advanceTimersByTimeAsync(5_000))
      expect(mockBearedFetch).toHaveBeenCalledTimes(1)
      expect(result.current.isFetching).toBe(true)
      expect(result.current.isSuccess).toBe(false)

      // Subsequent ticks must not overlap while the first refetch is still fetching
      await act(() => vi.advanceTimersByTimeAsync(15_000))
      expect(mockBearedFetch).toHaveBeenCalledTimes(1)

      // Resolving the in-flight request marks success and stops polling
      await act(async () => {
        resolveFetch({ id: '1' })
      })
      await waitFor(() => expect(result.current.isSuccess).toBe(true))
      expect(mockRecordSuccess).toHaveBeenCalled()

      await act(() => vi.advanceTimersByTimeAsync(15_000))
      expect(mockBearedFetch).toHaveBeenCalledTimes(1)
    })

    it('stops polling once all profile consumers unmount', async () => {
      const { unmount } = await failedProfile(new TypeError('Failed to fetch'))

      unmount()
      await act(() => vi.advanceTimersByTimeAsync(15_000))
      expect(mockBearedFetch).not.toHaveBeenCalled()
    })
  })
})
