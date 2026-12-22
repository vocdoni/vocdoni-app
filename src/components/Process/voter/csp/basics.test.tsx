import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { VocdoniApiError } from '@vocdoni/api-client'
import { AllProviders } from '~src/test-utils'
import { KnownCspError, translateCspError, useCspAuth1, useCspAuthPending } from './basics'
import { useVoterIdentify } from '../use-voter-identify'

const { auth0, auth1 } = vi.hoisted(() => ({ auth0: vi.fn(), auth1: vi.fn() }))

vi.mock('@vocdoni/react-components', async (importOriginal) => {
  const actual = (await importOriginal()) as typeof import('@vocdoni/react-components')
  return {
    ...actual,
    useElection: () => ({ election: undefined }),
    useElectionAuth: () => ({ auth0, auth1 }),
  }
})

beforeEach(() => {
  auth0.mockReset()
  auth1.mockReset()
})

describe('translateCspError', () => {
  const t = ((key: string) => key) as never
  const apiError = (code: number, data?: Record<string, unknown>) =>
    new VocdoniApiError(400, { code, error: 'server error', data }, 'server error', code)

  it.each([
    [40029, 'csp.errors.participant_not_found'],
    [40802, 'csp.errors.participant_not_found'],
    [40017, 'csp.errors.too_many_attempts'],
    [40103, 'csp.errors.requests_on_cooldown'],
    [40801, 'csp.errors.zero_voting_weight'],
  ])('says it recognised %i', (code, message) => {
    expect(translateCspError(apiError(code), t)).toEqual({ message, known: true })
  })

  it('words a failed match without blaming a field when the census asks for a password', () => {
    expect(translateCspError(apiError(40802), t, { hasPassword: true })).toEqual({
      message: 'csp.errors.credentials_or_password_incorrect',
      known: true,
    })
  })

  it.each([
    [40001, 'code', 'csp.errors.code_rejected'],
    [40001, 'resend', 'csp.errors.resend_expired'],
    [40005, 'identify', 'csp.errors.missing_data'],
    [40017, 'resend', 'csp.errors.resend_limit'],
    [40104, 'code', 'csp.code_wrong'],
    [40105, 'code', 'csp.errors.code_locked'],
    [40106, 'code', 'csp.errors.resend_expired'],
    [40106, 'resend', 'csp.errors.resend_expired'],
    [40107, 'code', 'csp.errors.code_superseded'],
  ] as const)('words %i on the %s step as the SDK does', (code, step, message) => {
    expect(translateCspError(apiError(code), t, { step })).toEqual({ message, known: true })
  })

  it.each(['identify', 'resend'] as const)('words 40025 on the %s step as an SMS it cannot send', (step) => {
    expect(translateCspError(apiError(40025), t, { step })).toEqual({
      message: 'csp.errors.sms_unavailable',
      known: true,
    })
  })

  it('does not word 40025 on the code step', () => {
    expect(translateCspError(apiError(40025), t, { step: 'code' })).toEqual({ message: 'server error', known: false })
  })

  it('words those codes only on their own step, and 40017 with the generic message elsewhere', () => {
    expect(translateCspError(apiError(40001), t, { step: 'identify' })).toEqual({
      message: 'server error',
      known: false,
    })
    expect(translateCspError(apiError(40005), t, { step: 'code' })).toEqual({ message: 'server error', known: false })
    expect(translateCspError(apiError(40017), t, { step: 'code' })).toEqual({
      message: 'csp.errors.too_many_attempts',
      known: true,
    })
  })

  it.each([40104, 40105, 40107])('does not word %i outside the code step', (code) => {
    expect(translateCspError(apiError(code), t, { step: 'resend' })).toEqual({ message: 'server error', known: false })
  })

  it.each([
    [41_200, 'csp.errors.requests_on_cooldown_seconds'],
    [60_000, 'csp.errors.requests_on_cooldown_minutes'],
    [3_599_000, 'csp.errors.requests_on_cooldown_minutes'],
    [3_600_000, 'csp.errors.requests_on_cooldown_hours'],
  ])('words a 40103 wait of %i ms as a duration', (coolDownTime, message) => {
    expect(translateCspError(apiError(40103, { coolDownTime }), t)).toEqual({ message, known: true })
  })

  it('carries the 40103 wait on the KnownCspError, so the code screen can count it down', async () => {
    auth1.mockRejectedValue(
      new VocdoniApiError(
        400,
        { code: 40103, error: 'server error', data: { coolDownTime: 41_200 } },
        'server error',
        40103
      )
    )
    const { result } = renderHook(() => useCspAuth1(), { wrapper: AllProviders })
    await expect(result.current.mutateAsync('123456')).rejects.toMatchObject({ retryAfterMs: 41_200 })
  })

  it('keeps the raw message of anything else and says it did not recognise it', () => {
    expect(translateCspError(apiError(50000), t)).toEqual({ message: 'server error', known: false })
    expect(translateCspError(new TypeError('fetch failed'), t)).toEqual({ message: 'fetch failed', known: false })
    expect(translateCspError('boom', t)).toEqual({ message: 'boom', known: false })
  })

  it('makes the mutations throw a recognised refusal as a KnownCspError and pass anything else on', async () => {
    auth1.mockRejectedValue(new VocdoniApiError(400, { code: 40103, error: 'server error' }, 'server error', 40103))
    const known = renderHook(() => useCspAuth1(), { wrapper: AllProviders })
    await expect(known.result.current.mutateAsync('123456')).rejects.toBeInstanceOf(KnownCspError)
    const raw = new TypeError('fetch failed')
    auth1.mockRejectedValue(raw)
    const other = renderHook(() => useCspAuth1(), { wrapper: AllProviders })
    await expect(other.result.current.mutateAsync('123456')).rejects.toBe(raw)
  })
})

describe('useCspAuthPending', () => {
  it('stays pending after the dialog that submitted the code unmounts', async () => {
    let resolve!: () => void
    auth1.mockReturnValue(new Promise<void>((r) => (resolve = r)))
    const client = new QueryClient()
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    )

    const submitter = renderHook(() => useCspAuth1(), { wrapper })
    const other = renderHook(() => useCspAuthPending(), { wrapper })

    act(() => {
      void submitter.result.current.mutateAsync('123456')
    })
    submitter.unmount()

    await waitFor(() => expect(other.result.current).toBe(true))

    await act(async () => resolve())
    await waitFor(() => expect(other.result.current).toBe(false))
  })

  it('also covers an identify request sent from a dialog that was closed', async () => {
    let resolve!: () => void
    auth0.mockReturnValue(new Promise<void>((r) => (resolve = r)))
    const client = new QueryClient()
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    )

    const submitter = renderHook(() => useVoterIdentify(), { wrapper })
    const other = renderHook(() => useCspAuthPending(), { wrapper })

    act(() => {
      void submitter.result.current.mutateAsync({ memberNumber: '1' })
    })
    submitter.unmount()

    await waitFor(() => expect(other.result.current).toBe(true))

    await act(async () => resolve())
    await waitFor(() => expect(other.result.current).toBe(false))
  })
})
