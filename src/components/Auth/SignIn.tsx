import {
  AlertRoot as Alert,
  AlertDescription,
  AlertIndicator,
  Box,
  Button,
  Flex,
  Icon,
  Link,
  Text,
} from '@chakra-ui/react'
import { useMutation } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { FormProvider, useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { NavLink, useNavigate, useOutletContext } from 'react-router'
import { useAnalytics } from '~components/AnalyticsProvider'
import {
  api,
  ApiEndpoints,
  apiErrorDetails,
  ErrorCode,
  getApiErrorMessage,
  UnauthorizedApiError,
  UnverifiedApiError,
} from '~components/Auth/api'
import { ILoginParams } from '~components/Auth/authQueries'
import { useAuth } from '~components/Auth/useAuth'
import { VerificationPending } from '~components/Auth/Verify'
import { getLastSignInMethod, setLastSignInMethod, SignInMethod } from '~components/Auth/lastSignIn'
import { LastUsed } from '~components/Auth/LastUsed'
import { isMFAChallenge, MFAChallenge, signInWithPasskey } from '~components/Auth/mfa'
import { MFAChallengeStep } from '~components/Auth/MFAChallengeStep'
import { useMFAErrorText } from '~components/Auth/MFACodeForm'
import { isPasskeyCancelled, passkeysSupported } from '~components/Auth/webauthn'
import InputBasic from '~components/Form/InputBasic'
import InputPassword from '~components/Form/InputPassword'
import { OrSeparator } from '~components/Layout/Separators'
import { useToast } from '~components/Toast'
import { AuthOutletContextType } from '~elements/LayoutAuth'
import { Routes } from '~src/router/routes'
import { KeyIcon } from '~theme/icons'
import { AnalyticsEvents } from '~utils/analytics'
import { safeAppPath } from '~utils/url'
import GoogleAuth from './GoogleAuth'

type FormData = ILoginParams

// Kept as flags and errors, not as text, so the alert follows a language switch.
type LoginError = { message?: string; invalidCredentials?: boolean; mfa?: unknown; expired?: boolean }

const useVerificationCodeStatus = () =>
  useMutation({
    mutationFn: async (email: string) => {
      return await api<{ email: string; expiration: string; valid: boolean }>(
        `${ApiEndpoints.VerifyCode}?email=${encodeURIComponent(email)}`
      )
    },
  })

const useResendVerificationCode = () =>
  useMutation({
    mutationFn: async (email: string) => {
      await api(ApiEndpoints.VerifyCode, {
        method: 'POST',
        body: { email },
      })
    },
  })

type SignInProps = {
  email?: string
  // Navigation targets, overridable so the integrators app can reuse this component with its
  // own routes. Defaults preserve the regular /account flow behavior.
  successRoute?: string
  signUpRoute?: string
  recoveryRoute?: string
  verifyNextRoute?: string
  // Where a Google sign-in that created the account lands.
  googleRegisteredRoute?: string
}

const SignIn = ({
  email: emailProp,
  successRoute = Routes.dashboard.base,
  signUpRoute = Routes.auth.signUp,
  recoveryRoute = Routes.auth.recovery,
  verifyNextRoute,
  googleRegisteredRoute = Routes.auth.organizationCreate,
}: SignInProps) => {
  const { t } = useTranslation()
  const toast = useToast()
  const navigate = useNavigate()
  const { setTitle, setSubtitle } = useOutletContext<AuthOutletContextType>()
  const { trackEvent } = useAnalytics()
  const methods = useForm<FormData>({
    defaultValues: { email: emailProp },
  })
  const {
    handleSubmit,
    watch,
    formState: { isSubmitting },
  } = methods
  const email = watch('email', emailProp)

  const {
    login: { mutateAsync: login, reset },
    setSession,
  } = useAuth()
  const [verifyNeeded, setVerifyNeeded] = useState(false)
  const [loginError, setLoginError] = useState<LoginError | null>(null)
  const [lastUsed] = useState(getLastSignInMethod)
  const [challenge, setChallenge] = useState<MFAChallenge | null>(null)
  const [passkeyPending, setPasskeyPending] = useState(false)
  const mfaErrorText = useMFAErrorText()
  const { mutateAsync: checkVerificationCodeStatus } = useVerificationCodeStatus()
  const { mutateAsync: resendVerificationCode } = useResendVerificationCode()

  // Keyed on `t` so the title follows a language switch.
  useEffect(() => {
    setTitle(t('signin_title'))
    setSubtitle(t('signin_subtitle'))
  }, [setTitle, setSubtitle, t])

  // reset the form to clear the errors
  useEffect(() => {
    reset()
  }, [])

  useEffect(() => {
    const subscription = watch(() => {
      setLoginError((prev) => (prev ? null : prev))
    })
    return () => subscription.unsubscribe()
  }, [watch])

  const signedIn = (method: SignInMethod) => {
    setLastSignInMethod(method)
    trackEvent({ name: AnalyticsEvents.UserLoggedIn, props: { method } })
    const redirect = localStorage.getItem('redirectTo')
    localStorage.removeItem('redirectTo')
    navigate(safeAppPath(redirect, successRoute))
  }

  const onPasskey = async () => {
    setLoginError(null)
    setPasskeyPending(true)
    try {
      setSession(await signInWithPasskey())
      signedIn('passkey')
    } catch (e) {
      if (!isPasskeyCancelled(e)) setLoginError({ mfa: e })
    } finally {
      setPasskeyPending(false)
    }
  }

  const onSubmit = async (data: FormData) => {
    setLoginError(null)
    await login(data)
      .then((response) => {
        if (isMFAChallenge(response)) return setChallenge(response)
        signedIn('password')
      })
      .catch(async (e) => {
        if (e instanceof UnverifiedApiError && email) {
          try {
            const verificationData = await checkVerificationCodeStatus(email)
            if (verificationData.valid) {
              setVerifyNeeded(true)
              return
            }
            // Code expired, resend verification code
            await resendVerificationCode(email)
            setVerifyNeeded(true)
            toast({
              title: t('verification_code_resent', { defaultValue: 'Verification code resent!' }),
              type: 'success',
              duration: 5000,
              closable: true,
            })
          } catch (error) {
            setLoginError({ message: getApiErrorMessage(error) })
          }
        } else if (apiErrorDetails(e)?.code === ErrorCode.MFAMethodUnavailable) {
          setLoginError({ mfa: e })
        } else {
          setLoginError({ message: getApiErrorMessage(e), invalidCredentials: e instanceof UnauthorizedApiError })
        }
      })
  }

  if (verifyNeeded) {
    return <VerificationPending email={email} nextRoute={verifyNextRoute} />
  }

  if (challenge) {
    return (
      <MFAChallengeStep
        challenge={challenge}
        onVerified={({ token, expirity }) => {
          setSession({ token, expirity })
          signedIn('password')
        }}
        onRestart={() => {
          setChallenge(null)
          setLoginError({ expired: true })
        }}
        onBack={() => setChallenge(null)}
      />
    )
  }

  return (
    <>
      <FormProvider {...methods}>
        <Box as='form' onSubmit={handleSubmit(onSubmit)} mb='6'>
          <Flex flexDirection='column' gap='4' mb='4'>
            <InputBasic
              formValue='email'
              label={t('email')}
              placeholder={t('email_placeholder', { defaultValue: 'your@email.com' })}
              type='email'
              autoComplete='email'
            />
            <Flex flexDir='column' gap='0'>
              <InputPassword
                formValue='password'
                label={t('password')}
                placeholder={t('password_placeholder', { defaultValue: 'Enter your password' })}
                autoComplete='current-password'
                required
              />
              {/* minH keeps the lone link a 24px target (WCAG 2.5.8) without growing its text. */}
              <Link
                asChild
                size='xs'
                emphasis='strong'
                alignSelf='end'
                display='inline-flex'
                alignItems='center'
                minH='6'
              >
                <NavLink to={recoveryRoute}>{t('forgot_password_title')}</NavLink>
              </Link>
            </Flex>
            {loginError && (
              <Alert status='error' role='alert'>
                <AlertIndicator />
                <AlertDescription>
                  {/* The API words a wrong email or password in English only */}
                  {loginError.invalidCredentials
                    ? t('signin_invalid_credentials', {
                        defaultValue: 'Wrong email or password. Check them and try again.',
                      })
                    : loginError.expired
                      ? t('mfa.signin.expired', { defaultValue: 'The sign-in took too long. Sign in again.' })
                      : loginError.mfa
                        ? mfaErrorText(loginError.mfa)
                        : loginError.message}
                </AlertDescription>
              </Alert>
            )}
          </Flex>
          <LastUsed show={lastUsed === 'password'}>
            <Button type='submit' w='full' loading={isSubmitting}>
              {t('signin')}
            </Button>
          </LastUsed>
          <OrSeparator my='6' />
        </Box>
      </FormProvider>
      <Flex flexDirection='column' gap='3'>
        <LastUsed show={lastUsed === 'google'}>
          <GoogleAuth successRoute={successRoute} registeredRoute={googleRegisteredRoute} />
        </LastUsed>
        {passkeysSupported() && (
          <LastUsed show={lastUsed === 'passkey'}>
            <Button variant='outline' w='full' loading={passkeyPending} onClick={onPasskey}>
              <Icon as={KeyIcon} />
              {t('mfa.signin.passkey', { defaultValue: 'Sign in with a passkey' })}
            </Button>
          </LastUsed>
        )}
      </Flex>

      <Text
        display={'flex'}
        justifyContent={'center'}
        alignItems={'center'}
        fontWeight='bold'
        textStyle='body-sm'
        mt='6'
      >
        {t('not_registred_yet')}
        <Link asChild ml='1' emphasis='strong' size='sm'>
          <NavLink to={signUpRoute}>{t('signup_title')}</NavLink>
        </Link>
      </Text>
    </>
  )
}

export default SignIn
