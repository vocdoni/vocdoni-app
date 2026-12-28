import { Button, Flex, Text } from '@chakra-ui/react'
import { useQueryClient } from '@tanstack/react-query'
import { createContext, ReactNode, useCallback, useContext, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { QueryKeys } from '~queries/keys'
import { useProfile } from '~queries/account'
import { ApiEndpoints, apiErrorDetails, ErrorCode } from './api'
import { MFADialog } from './MFADialog'
import { MFACodeMethod, MFAMethod, MFASession } from './mfa'
import { MFACodeForm } from './MFACodeForm'
import { useAuth } from './useAuth'
import { getPasskeyAssertion } from './webauthn'

type WithStepUp = <T>(call: () => Promise<T>) => Promise<T>

// Thrown instead of the original 40194 when the user closes the step-up: nothing to report.
class StepUpCancelledError extends Error {}

export const isStepUpCancelled = (error: unknown) => error instanceof StepUpCancelledError

// Opens the step-up dialog; resolves once the second factor is verified.
const StepUpContext = createContext<(() => Promise<void>) | null>(null)

/**
 * Runs a sensitive change and, when the API answers it needs a recent authentication (40194), asks for the second
 * factor (or a new sign-in) and retries it once. Outside a StepUpProvider a 40194 reaches the caller.
 */
export const useStepUp = () => {
  const ask = useContext(StepUpContext)
  return useCallback<WithStepUp>(
    async (call) => {
      try {
        return await call()
      } catch (error) {
        if (!ask || apiErrorDetails(error)?.code !== ErrorCode.StepUpRequired) throw error
        await ask()
        return call()
      }
    },
    [ask]
  )
}

// Asks for the second factor up front, as an organization that requires it does; null outside a StepUpProvider.
export const useAskStepUp = () => useContext(StepUpContext)

type Waiter = { resolve: () => void; reject: (error: unknown) => void }

export const StepUpProvider = ({ children }: { children: ReactNode }) => {
  const [waiters, setWaiters] = useState<Waiter[]>([])

  const ask = useCallback(
    () => new Promise<void>((resolve, reject) => setWaiters((current) => [...current, { resolve, reject }])),
    []
  )

  const done = (verified: boolean) => {
    waiters.forEach((waiter) => (verified ? waiter.resolve() : waiter.reject(new StepUpCancelledError())))
    setWaiters([])
  }

  return (
    <StepUpContext.Provider value={ask}>
      {children}
      {/* Mounted only while asked: its profile query must not run, or report connection failures, on every page. */}
      {waiters.length > 0 && <StepUpDialog onDone={done} />}
    </StepUpContext.Provider>
  )
}

type PasskeyOptions = { publicKey: Record<string, any>; stepUpToken: string }

const StepUpDialog = ({ onDone }: { onDone: (verified: boolean) => void }) => {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { bearedFetch, setSession, logout } = useAuth()
  const { data: profile } = useProfile()
  const mfa = profile?.mfa

  const methods: MFAMethod[] = []
  if (mfa?.totp && !mfa.totpDisabled) methods.push('otp')
  if (mfa?.passkeys?.length) methods.push('passkey')
  if (mfa?.recoveryCodesLeft) methods.push('recovery')

  const verified = (session: MFASession) => {
    setSession({ token: session.token, expirity: session.expirity })
    // A spent recovery code and the organizations the session can act on both change.
    queryClient.invalidateQueries({ queryKey: QueryKeys.profile })
    onDone(true)
  }

  const onCode = (method: MFACodeMethod, code: string) =>
    bearedFetch<MFASession>(ApiEndpoints.StepUp, { method: 'POST', body: { method, code } }).then(verified)

  const onPasskey = async () => {
    const { publicKey, stepUpToken } = await bearedFetch<PasskeyOptions>(ApiEndpoints.StepUpPasskeyOptions, {
      method: 'POST',
    })
    const body = { stepUpToken, credential: await getPasskeyAssertion(publicKey) }
    verified(await bearedFetch<MFASession>(ApiEndpoints.StepUpPasskeyVerify, { method: 'POST', body }))
  }

  const hasFactor = !!mfa && (mfa.totp || mfa.passkeys.length > 0)

  return (
    <MFADialog
      open
      onClose={() => onDone(false)}
      title={t('mfa.stepup.title', { defaultValue: 'Confirm it is you' })}
      description={
        methods.length
          ? t('mfa.stepup.description', {
              defaultValue: 'This change needs a recent verification with your second factor.',
            })
          : undefined
      }
    >
      {profile && methods.length > 0 && <MFACodeForm methods={methods} onCode={onCode} onPasskey={onPasskey} />}
      {profile && !methods.length && (
        <Flex direction='column' gap='4'>
          <Text textStyle='body-sm'>
            {hasFactor
              ? t('mfa.stepup.no_usable_factor', {
                  defaultValue: 'None of your second factors can be used now. Contact support to recover access.',
                })
              : t('mfa.stepup.sign_in_again', {
                  defaultValue: 'For your security, sign in again before making this change.',
                })}
          </Text>
          {!hasFactor && (
            <Button
              alignSelf='flex-end'
              onClick={() => {
                onDone(false)
                logout()
              }}
            >
              {t('mfa.stepup.sign_in_again_action', { defaultValue: 'Sign in again' })}
            </Button>
          )}
        </Flex>
      )}
    </MFADialog>
  )
}
