import { api, ApiEndpoints, ApiError } from './api'
import type { LoginResponse } from './authQueries'
import { getPasskeyAssertion } from './webauthn'

export type MFAMethod = 'otp' | 'passkey' | 'recovery'
export type MFACodeMethod = Exclude<MFAMethod, 'passkey'>

// What /auth/login and /oauth/exchange answer, instead of a session, for an account with a second factor.
export type MFAChallenge = {
  mfaRequired: true
  mfaToken: string
  methods: MFAMethod[]
  expiresAt: string
}

export type MFASession = LoginResponse & {
  registered?: boolean
  linked?: boolean
  // Present only after a recovery code was spent.
  recoveryCodesLeft?: number
}

type PublicKeyJSON = Record<string, any>

export const isMFAChallenge = (response: unknown): response is MFAChallenge =>
  !!response && (response as MFAChallenge).mfaRequired === true

export const verifyMFACode = (mfaToken: string, method: MFACodeMethod, code: string) =>
  api<MFASession>(ApiEndpoints.MFAVerify, { method: 'POST', body: { mfaToken, method, code } })

export const verifyMFAPasskey = async (mfaToken: string) => {
  const { publicKey } = await api<{ publicKey: PublicKeyJSON }>(ApiEndpoints.MFAPasskeyOptions, {
    method: 'POST',
    body: { mfaToken },
  })
  const credential = await getPasskeyAssertion(publicKey)
  return api<MFASession>(ApiEndpoints.MFAPasskeyVerify, { method: 'POST', body: { mfaToken, credential } })
}

// Passwordless: the passkey alone signs in, so it never answers a challenge.
export const signInWithPasskey = async () => {
  const { publicKey, ceremony } = await api<{ publicKey: PublicKeyJSON; ceremony: string }>(
    ApiEndpoints.PasskeyLoginOptions,
    { method: 'POST' }
  )
  const credential = await getPasskeyAssertion(publicKey)
  return api<LoginResponse>(ApiEndpoints.PasskeyLogin, { method: 'POST', body: { ceremony, credential } })
}

// Whole minutes until a throttled (429) request may be retried, from its Retry-After header.
export const retryAfterMinutes = (error: unknown): number | undefined => {
  const seconds = Number(error instanceof ApiError ? error.response?.headers?.get('Retry-After') : undefined)
  return seconds > 0 ? Math.ceil(seconds / 60) : undefined
}
