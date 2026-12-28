import {
  AlertRoot as Alert,
  AlertDescription,
  AlertIndicator,
  Button,
  FieldLabel,
  FieldRoot,
  Flex,
  Icon,
  Input,
  PinInputControl,
  PinInputInput,
  PinInputLabel,
  PinInputRoot,
} from '@chakra-ui/react'
import { FormEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { KeyIcon } from '~theme/icons'
import { apiErrorDetails, ErrorCode, getApiErrorMessage } from './api'
import { MFACodeMethod, MFAMethod, retryAfterMinutes } from './mfa'
import { isPasskeyCancelled, passkeysSupported } from './webauthn'

const EMPTY_PIN = ['', '', '', '', '', '']

// Kept as a function of the error, not as text, so a shown message follows a language switch.
export const useMFAErrorText = () => {
  const { t } = useTranslation()
  return (error: unknown): string => {
    if (isPasskeyCancelled(error)) {
      return t('mfa.error.passkey_cancelled', { defaultValue: 'The passkey request was cancelled or timed out.' })
    }
    switch (apiErrorDetails(error)?.code) {
      case ErrorCode.MFAWrongCode:
        return t('mfa.error.wrong_code', { defaultValue: 'That code is not valid. Check it and try again.' })
      case ErrorCode.MFAThrottled: {
        const minutes = retryAfterMinutes(error)
        return minutes
          ? t('mfa.error.throttled', { defaultValue: 'Too many attempts. Try again in {{minutes}} min.', minutes })
          : t('mfa.error.throttled_later', { defaultValue: 'Too many attempts. Wait a few minutes and try again.' })
      }
      case ErrorCode.MFAMethodUnavailable:
        return t('mfa.error.unavailable', {
          defaultValue: 'This method is not available for your account. Contact support to recover access.',
        })
      case ErrorCode.PasskeyFailed:
        return t('mfa.error.passkey_failed', {
          defaultValue: 'The passkey could not be verified. Try again or use another method.',
        })
      case ErrorCode.MFAChallengeInvalid:
        return t('mfa.error.expired', { defaultValue: 'This verification expired. Start again.' })
      case ErrorCode.MFARequiredByOrg:
        return t('mfa.error.required_by_org', {
          defaultValue: 'An organization you belong to requires two-factor authentication. Keep at least one factor.',
        })
      case ErrorCode.MFAUnavailable:
        return t('mfa.error.not_configured', {
          defaultValue: 'Two-factor authentication is not available right now. Try again later.',
        })
      default:
        return getApiErrorMessage(error) || t('mfa.error.generic', { defaultValue: 'Something went wrong. Try again.' })
    }
  }
}

type MFACodeFormProps = {
  methods: MFAMethod[]
  // Each resolves once verified; a rejection is shown under the code.
  onCode: (method: MFACodeMethod, code: string) => Promise<unknown>
  onPasskey?: () => Promise<unknown>
}

// The second factor: an authenticator code, a recovery code or a passkey, as the account allows.
export const MFACodeForm = ({ methods, onCode, onPasskey }: MFACodeFormProps) => {
  const { t } = useTranslation()
  const errorText = useMFAErrorText()
  const hasOtp = methods.includes('otp')
  const hasRecovery = methods.includes('recovery')
  const hasCodes = hasOtp || hasRecovery
  const canPasskey = !!onPasskey && methods.includes('passkey') && passkeysSupported()
  const [mode, setMode] = useState<MFACodeMethod>(hasOtp ? 'otp' : 'recovery')
  const [pin, setPin] = useState<string[]>(EMPTY_PIN)
  const [recoveryCode, setRecoveryCode] = useState('')
  const [pending, setPending] = useState<'code' | 'passkey' | null>(null)
  const [error, setError] = useState<unknown>(null)

  const run = async (kind: 'code' | 'passkey', action: () => Promise<unknown>) => {
    if (pending) return
    setPending(kind)
    setError(null)
    try {
      await action()
    } catch (e) {
      setError(e)
      setPin(EMPTY_PIN)
    } finally {
      setPending(null)
    }
  }

  const submitCode = (code: string) => {
    if (code.trim()) void run('code', () => onCode(mode, code.trim()))
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    submitCode(mode === 'otp' ? pin.join('') : recoveryCode)
  }

  const switchMode = () => {
    setMode(mode === 'otp' ? 'recovery' : 'otp')
    setError(null)
  }

  return (
    <Flex as='form' direction='column' gap='4' onSubmit={onSubmit}>
      {hasCodes &&
        (mode === 'otp' ? (
          <PinInputRoot
            otp
            type='numeric'
            count={6}
            value={pin}
            autoFocus
            disabled={pending === 'code'}
            onValueChange={({ value }) => setPin(value)}
            onValueComplete={({ valueAsString }) => submitCode(valueAsString)}
          >
            <PinInputLabel>
              {t('mfa.code.otp_label', { defaultValue: 'Code from your authenticator app' })}
            </PinInputLabel>
            <PinInputControl>
              {EMPTY_PIN.map((_, index) => (
                <PinInputInput key={index} index={index} />
              ))}
            </PinInputControl>
          </PinInputRoot>
        ) : (
          <FieldRoot>
            <FieldLabel>{t('mfa.code.recovery_label', { defaultValue: 'Recovery code' })}</FieldLabel>
            <Input
              value={recoveryCode}
              onChange={(e) => setRecoveryCode(e.target.value)}
              autoComplete='off'
              autoCapitalize='off'
              spellCheck={false}
              autoFocus
            />
          </FieldRoot>
        ))}
      {!!error && (
        <Alert status='error' role='alert'>
          <AlertIndicator />
          <AlertDescription>{errorText(error)}</AlertDescription>
        </Alert>
      )}
      {hasCodes && (
        <Button type='submit' w='full' loading={pending === 'code'} disabled={pending === 'passkey'}>
          {t('mfa.code.verify', { defaultValue: 'Verify' })}
        </Button>
      )}
      {canPasskey && (
        <Button
          type='button'
          variant='outline'
          w='full'
          loading={pending === 'passkey'}
          disabled={pending === 'code'}
          onClick={() => onPasskey && run('passkey', onPasskey)}
        >
          <Icon as={KeyIcon} />
          {t('mfa.code.use_passkey', { defaultValue: 'Use a passkey' })}
        </Button>
      )}
      {hasOtp && hasRecovery && (
        <Button type='button' variant='link' size='sm' alignSelf='center' onClick={switchMode}>
          {mode === 'otp'
            ? t('mfa.code.use_recovery', { defaultValue: 'Use a recovery code' })
            : t('mfa.code.use_otp', { defaultValue: 'Use your authenticator app' })}
        </Button>
      )}
    </Flex>
  )
}
