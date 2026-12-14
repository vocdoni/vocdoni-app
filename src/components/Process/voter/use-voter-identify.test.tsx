import { renderHook } from '@testing-library/react'
import { VocdoniApiError } from '@vocdoni/api-client'
import type { ReactNode } from 'react'
import { AllProviders } from '~src/test-utils'
import { CspAuthProvider } from './csp/CspStepsProvider'
import { useVoterIdentify } from './use-voter-identify'

const { auth0 } = vi.hoisted(() => ({ auth0: vi.fn() }))

vi.mock('@vocdoni/react-components', async (importOriginal) => {
  const actual = (await importOriginal()) as typeof import('@vocdoni/react-components')
  return {
    ...actual,
    useElection: () => ({ election: undefined }),
    useElectionAuth: () => ({ auth0 }),
  }
})

const messages = {
  participantNotFound: 'The voter is not listed in the census, or the provided credentials are incorrect.',
  credentialsOrPassword: "We couldn't verify your identity. Check your credentials and your password and try again.",
  requestsOnCooldown: 'Too many requests. Please wait a moment before trying again.',
  zeroVotingWeight: "You don't have enough voting power to access this vote.",
  tooManyAttempts: 'Too many attempts. Please try again later.',
  tooManyAttemptsMinutes: 'Too many attempts. Please try again in 2 minutes.',
  tooManyAttemptsHours: 'Too many attempts. Please try again in 2 hours.',
  smsUnavailable:
    "We can't send a code by SMS to this number. Use another way to receive it, or contact the organization.",
}

const mockAuthError = (code: number, error = 'server error', data?: Record<string, unknown>) => {
  auth0.mockRejectedValue(new VocdoniApiError(400, { code, error, data }, error, code))
}
beforeEach(() => {
  auth0.mockReset()
})

describe('useVoterIdentify errors', () => {
  it('maps 40025 to the sms_unavailable message', async () => {
    mockAuthError(40025)
    const { result } = renderHook(() => useVoterIdentify(), { wrapper: AllProviders })

    await expect(result.current.mutateAsync({})).rejects.toMatchObject({
      message: messages.smsUnavailable,
      known: true,
    })
  })

  it('maps 40029 to participant not found message', async () => {
    mockAuthError(40029)
    const { result } = renderHook(() => useVoterIdentify(), { wrapper: AllProviders })

    await expect(result.current.mutateAsync({})).rejects.toMatchObject({
      message: messages.participantNotFound,
      known: true,
      mismatch: true,
    })
  })

  it('maps 40802 to participant not found message', async () => {
    mockAuthError(40802)
    const { result } = renderHook(() => useVoterIdentify(), { wrapper: AllProviders })

    await expect(result.current.mutateAsync({})).rejects.toMatchObject({
      message: messages.participantNotFound,
      known: true,
      mismatch: true,
    })
  })

  it.each([40029, 40802])('maps %i to the password-aware message when the census asks for a password', async (code) => {
    mockAuthError(code)
    const wrapper = ({ children }: { children: ReactNode }) => (
      <AllProviders>
        <CspAuthProvider censusData={{ authFields: ['memberNumber', 'password'], twoFaFields: [] }}>
          {children}
        </CspAuthProvider>
      </AllProviders>
    )
    const { result } = renderHook(() => useVoterIdentify(), { wrapper })

    await expect(result.current.mutateAsync({})).rejects.toMatchObject({
      message: messages.credentialsOrPassword,
      known: true,
      mismatch: true,
    })
  })

  it('keeps the participant not found message when the census has no password', async () => {
    mockAuthError(40029)
    const wrapper = ({ children }: { children: ReactNode }) => (
      <AllProviders>
        <CspAuthProvider censusData={{ authFields: ['memberNumber'], twoFaFields: [] }}>{children}</CspAuthProvider>
      </AllProviders>
    )
    const { result } = renderHook(() => useVoterIdentify(), { wrapper })

    await expect(result.current.mutateAsync({})).rejects.toMatchObject({
      message: messages.participantNotFound,
      known: true,
      mismatch: true,
    })
  })

  it('maps 40017 with retryAfter under an hour to a minutes message', async () => {
    mockAuthError(40017, 'max attempts', { retryAfter: 90 })
    const { result } = renderHook(() => useVoterIdentify(), { wrapper: AllProviders })

    await expect(result.current.mutateAsync({})).rejects.toMatchObject({
      message: messages.tooManyAttemptsMinutes,
      known: true,
      mismatch: false,
    })
  })

  it('maps 40017 with retryAfter of an hour or more to an hours message', async () => {
    mockAuthError(40017, 'max attempts', { retryAfter: 7200 })
    const { result } = renderHook(() => useVoterIdentify(), { wrapper: AllProviders })

    await expect(result.current.mutateAsync({})).rejects.toMatchObject({
      message: messages.tooManyAttemptsHours,
      known: true,
      mismatch: false,
    })
  })

  it('maps 40017 without retryAfter to a generic message', async () => {
    mockAuthError(40017, 'max attempts')
    const { result } = renderHook(() => useVoterIdentify(), { wrapper: AllProviders })

    await expect(result.current.mutateAsync({})).rejects.toMatchObject({
      message: messages.tooManyAttempts,
      known: true,
      mismatch: false,
    })
  })

  it('maps 40103 to requests on cooldown message', async () => {
    mockAuthError(40103)
    const { result } = renderHook(() => useVoterIdentify(), { wrapper: AllProviders })

    await expect(result.current.mutateAsync({})).rejects.toMatchObject({
      message: messages.requestsOnCooldown,
      known: true,
      mismatch: false,
    })
  })

  it('maps 40801 to zero voting weight message', async () => {
    mockAuthError(40801)
    const { result } = renderHook(() => useVoterIdentify(), { wrapper: AllProviders })

    await expect(result.current.mutateAsync({})).rejects.toMatchObject({
      message: messages.zeroVotingWeight,
      known: true,
      mismatch: false,
    })
  })

  it('keeps the API message for unmapped codes', async () => {
    mockAuthError(50000, 'unexpected failure')
    const { result } = renderHook(() => useVoterIdentify(), { wrapper: AllProviders })

    await expect(result.current.mutateAsync({})).rejects.toMatchObject({ message: 'unexpected failure', known: false })
  })
})
