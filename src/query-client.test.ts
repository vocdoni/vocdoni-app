import { VocdoniApiError } from '@vocdoni/api-client'
import { ApiError, UnauthorizedApiError } from '~components/Auth/api'
import { createAppQueryClient } from './query-client'

const getRetry = () =>
  createAppQueryClient().getDefaultOptions().queries?.retry as (failureCount: number, error: unknown) => boolean

describe('createAppQueryClient', () => {
  it('serves revisited screens from cache for 30 seconds without refocus refetches', () => {
    const options = createAppQueryClient().getDefaultOptions().queries

    expect(options?.staleTime).toBe(30_000)
    expect(options?.refetchOnWindowFocus).toBe(false)
  })

  it('does not retry UnauthorizedApiError even without a response object', () => {
    const retry = getRetry()

    expect(retry(0, new UnauthorizedApiError({ error: 'nope' }))).toBe(false)
    expect(retry(0, new UnauthorizedApiError({ error: 'nope' }, { status: 401 } as Response))).toBe(false)
  })

  it.each([400, 401, 403, 404, 422])('does not retry %i ApiError or VocdoniApiError responses', (status) => {
    const retry = getRetry()

    expect(retry(0, new ApiError({ error: 'client error' }, { status } as Response))).toBe(false)
    expect(retry(0, new VocdoniApiError(status, { error: 'client error' }, 'client error'))).toBe(false)
  })

  it.each([408, 429])('retries %i ApiError and VocdoniApiError responses up to three times', (status) => {
    const retry = getRetry()

    expect(retry(0, new ApiError({ error: 'transient' }, { status } as Response))).toBe(true)
    expect(retry(2, new ApiError({ error: 'transient' }, { status } as Response))).toBe(true)
    expect(retry(3, new ApiError({ error: 'transient' }, { status } as Response))).toBe(false)

    expect(retry(0, new VocdoniApiError(status, { error: 'transient' }, 'transient'))).toBe(true)
    expect(retry(2, new VocdoniApiError(status, { error: 'transient' }, 'transient'))).toBe(true)
    expect(retry(3, new VocdoniApiError(status, { error: 'transient' }, 'transient'))).toBe(false)
  })

  it.each([500, 502, 503])('retries %i server errors up to three times', (status) => {
    const retry = getRetry()

    expect(retry(0, new ApiError({ error: 'server error' }, { status } as Response))).toBe(true)
    expect(retry(2, new ApiError({ error: 'server error' }, { status } as Response))).toBe(true)
    expect(retry(3, new ApiError({ error: 'server error' }, { status } as Response))).toBe(false)

    expect(retry(0, new VocdoniApiError(status, { error: 'server error' }, 'server error'))).toBe(true)
    expect(retry(2, new VocdoniApiError(status, { error: 'server error' }, 'server error'))).toBe(true)
    expect(retry(3, new VocdoniApiError(status, { error: 'server error' }, 'server error'))).toBe(false)
  })

  it('retries network errors and generic failures up to three times', () => {
    const retry = getRetry()

    expect(retry(0, new TypeError('Failed to fetch'))).toBe(true)
    expect(retry(2, new Error('boom'))).toBe(true)
    expect(retry(3, new Error('boom'))).toBe(false)
    expect(retry(0, new ApiError({ error: 'no response' }))).toBe(true)
  })
})
