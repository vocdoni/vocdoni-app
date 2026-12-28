import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'
import { ApiEndpoints } from '~components/Auth/api'
import type { LoginResponse } from '~components/Auth/authQueries'
import { useStepUp } from '~components/Auth/StepUp'
import { useAuth } from '~components/Auth/useAuth'
import { createPasskey } from '~components/Auth/webauthn'
import { QueryKeys } from './keys'

export type TotpEnrollment = { secret: string; uri: string; expiresAt: string }

// Recovery codes come only when the account had no set yet: they are shown once and never stored.
type Activation = LoginResponse & { recoveryCodes?: string[] }

type PasskeyOptions = { publicKey: Record<string, any> }

/**
 * The account security changes. Every call that reissues the session sets it, and every one that needs a recent
 * second factor goes through the step-up dialog.
 */
export const useMFAActions = () => {
  const { bearedFetch, setSession } = useAuth()
  const withStepUp = useStepUp()
  const queryClient = useQueryClient()

  // A change that reissues the session (activation, removal) answers with the new token.
  const changed = useCallback(
    <T extends object>(response: T) => {
      const { token, expirity } = response as Partial<LoginResponse>
      if (token && expirity) setSession({ token, expirity })
      queryClient.invalidateQueries({ queryKey: QueryKeys.profile })
      return response
    },
    [queryClient, setSession]
  )

  return useMemo(() => {
    const post = <T>(path: string, body?: unknown) => bearedFetch<T>(path, { method: 'POST', body })
    const remove = (path: string) => bearedFetch<LoginResponse>(path, { method: 'DELETE' })
    const passkeyPath = (id: string) => ApiEndpoints.MFAPasskey.replace('{id}', encodeURIComponent(id))

    return {
      startTotp: () => withStepUp(() => post<TotpEnrollment>(ApiEndpoints.MFATotp)),
      confirmTotp: async (code: string) => changed(await post<Activation>(ApiEndpoints.MFATotpConfirm, { code })),
      removeTotp: async () => changed(await withStepUp(() => remove(ApiEndpoints.MFATotp))),
      addPasskey: async (name: string) => {
        const options = await withStepUp(() => post<PasskeyOptions>(ApiEndpoints.MFAPasskeyOptionsCreate))
        const credential = await createPasskey(options.publicKey)
        const body = { credential, name: name.trim() || undefined }
        return changed(await post<Activation>(ApiEndpoints.MFAPasskeys, body))
      },
      removePasskey: async (id: string) => changed(await withStepUp(() => remove(passkeyPath(id)))),
      regenerateCodes: async () =>
        changed(await withStepUp(() => post<{ recoveryCodes: string[] }>(ApiEndpoints.MFARecoveryCodes))),
    }
  }, [bearedFetch, changed, withStepUp])
}
