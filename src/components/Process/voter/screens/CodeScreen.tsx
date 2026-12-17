import { Alert, Box, Button, chakra, PinInput, VisuallyHidden } from '@chakra-ui/react'
import { useEffect, useId, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { useCspAuthContext } from '~components/Process/voter/csp/CspStepsProvider'
import {
  KnownCspError,
  useCspAuth1,
  useCspAuthPending,
  useCspResend,
  useIsCspAuthBusy,
} from '~components/Process/voter/csp/basics'
import { useVoterFlow } from '../flow-context'
import { maskContact, textOf } from '../format'
import {
  InlineAction,
  ScreenHeading,
  ScreenHelp,
  ScreenHint,
  ScreenKicker,
  VoterScreenFrame,
} from '../parts/ScreenParts'
import { VoterActionBar } from '../parts/VoterActionBar'

const DIGITS = 6
// The backend's default wait between sends. The API returns the real wait (coolDownTime), but the SDK's resend does
// not expose it yet (vocdoni-integrator-sdk#128); a longer wait comes back as a 40103, which carries it.
const RESEND_WAIT_MS = 60_000
const empty = () => Array.from({ length: DIGITS }, () => '')

/**
 * The one-time code (board V4VoterWide 2): today's step 1 logic with the board's look. Six boxes that submit
 * themselves, resend, and "Enrere" back to identify (today's start over). The expiry sentence and the SMS switch are
 * omitted: nothing feeds them (audit F10).
 */
export const CodeScreen = () => {
  const { t } = useTranslation()
  const { election, moved } = useVoterFlow()
  const { authData, resetFlow } = useCspAuthContext()
  const formId = useId()
  const waitId = useId()
  const auth = useCspAuth1()
  const resend = useCspResend()
  const pending = useCspAuthPending()
  const isAuthBusy = useIsCspAuthBusy()
  const [code, setCode] = useState<string[]>(empty)
  const [resent, setResent] = useState(false)
  const [validation, setValidation] = useState<string | null>(null)
  const [waitUntil, setWaitUntil] = useState(0)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (waitUntil <= Date.now()) return
    const timer = setInterval(() => {
      const tick = Date.now()
      setNow(tick)
      if (tick >= waitUntil) clearInterval(timer)
    }, 1000)
    return () => clearInterval(timer)
  }, [waitUntil])
  const secondsLeft = Math.max(0, Math.ceil((waitUntil - now) / 1000))
  const waitFor = (ms: number) => {
    const start = Date.now()
    setNow(start)
    setWaitUntil(start + ms)
  }
  const complete = code.every((digit) => digit.trim() !== '')

  const submit = (digits: string[]) => {
    // Also guards the auto-submit, which runs before a render could disable the button.
    if (isAuthBusy()) return
    const filled = digits.filter((digit) => digit.trim() !== '').length
    if (filled < DIGITS) {
      setValidation(filled === 0 ? t('csp.step1.validation.required') : t('csp.step1.validation.length'))
      return
    }
    setValidation(null)
    auth.mutate(digits.join(''))
  }

  const sendAgain = async () => {
    if (secondsLeft > 0 || isAuthBusy()) return
    setResent(false)
    try {
      await resend.mutateAsync({ email: authData.email, phone: authData.phone })
      setResent(true)
      waitFor(RESEND_WAIT_MS)
    } catch (error) {
      // The mutation keeps the error for the screen; a 40103 also says how long to wait.
      if (error instanceof KnownCspError && error.retryAfterMs) waitFor(error.retryAfterMs)
    }
  }

  // The latest request decides what the screen says: a resend that went through clears an earlier code error, and a
  // failed resend shows its own sentence over it.
  const resentLast = resend.submittedAt > auth.submittedAt
  const failure = resentLast ? resend.error : auth.error
  const codeFailure = !resentLast && !!auth.error
  // A refusal the app words keeps its message; anything else is the SDK's own text, which the voter never sees:
  // a generic sentence instead, and the error in the console for support.
  // On this step, a mismatch code (40802/40029) means the OTP is wrong, not a census-mismatch: show the code sentence.
  const knownFailure = failure instanceof KnownCspError
  useEffect(() => {
    if (failure && !knownFailure) console.error('Voter code step failed:', failure)
  }, [failure, knownFailure])
  const failureMessage = !failure
    ? undefined
    : knownFailure
      ? (failure as KnownCspError).isMismatch
        ? t('csp.code_wrong')
        : failure.message
      : resentLast
        ? t('csp.step1.resend_failed')
        : t('csp.auth_failed')
  // A resend refused for its wait is no failure: the code already sent still works, and the countdown says the rest.
  const resendWaiting = resentLast && failure instanceof KnownCspError && failure.retryAfterMs !== undefined
  const errorMessage = validation ?? (resendWaiting ? undefined : failureMessage)
  const status = resent ? t('voter.code.resent') : resendWaiting && secondsLeft > 0 ? failureMessage : undefined

  return (
    <VoterScreenFrame kind='code'>
      <ScreenKicker>{textOf(election.title as Parameters<typeof textOf>[0])}</ScreenKicker>
      <ScreenHeading focus={moved}>{t('voter.code.title')}</ScreenHeading>
      <ScreenHelp>{t('voter.code.sent_to', { contact: maskContact(authData.email ?? authData.phone) })}</ScreenHelp>
      <chakra.form
        id={formId}
        mt='7'
        onSubmit={(event) => {
          event.preventDefault()
          submit(code)
        }}
      >
        <PinInput.Root
          variant='field'
          size='ballot'
          count={DIGITS}
          otp
          // Empty boxes are blank, as the board draws them, not Ark's "○" (conformance pass 2, N-1).
          placeholder=''
          value={code}
          invalid={codeFailure || !!validation}
          onValueChange={({ value }) => {
            setValidation(null)
            setCode(Array.from({ length: DIGITS }, (_, index) => value[index] ?? ''))
          }}
          onValueComplete={({ value }) => submit(value)}
        >
          <VisuallyHidden>
            <PinInput.Label>{t('voter.code.label')}</PinInput.Label>
          </VisuallyHidden>
          <PinInput.HiddenInput />
          <PinInput.Control display='flex' gap={{ base: '2', md: '2.5' }}>
            {Array.from({ length: DIGITS }, (_, index) => (
              <PinInput.Input key={index} index={index} />
            ))}
          </PinInput.Control>
        </PinInput.Root>
      </chakra.form>
      {errorMessage && (
        <Alert.Root status='error' layout='ballot' mt='6' role='alert'>
          <Alert.Content>
            <Alert.Description>{errorMessage}</Alert.Description>
          </Alert.Content>
        </Alert.Root>
      )}
      {/* Polite, unlike the alert: a resend that went through, or one refused only for its wait, is no failure. */}
      <Box role='status'>{status && <ScreenHint>{status}</ScreenHint>}</Box>
      {/* The link stays mounted while it waits, so focus stays on it; the countdown below describes it. */}
      <ScreenHint>
        <Trans
          i18nKey='voter.code.resend'
          components={{
            resend: (
              <InlineAction
                onClick={sendAgain}
                ariaDisabled={pending || secondsLeft > 0}
                ariaDescribedBy={secondsLeft > 0 ? waitId : undefined}
              />
            ),
          }}
        />
      </ScreenHint>
      {secondsLeft > 0 && (
        <ScreenHint>
          <span id={waitId}>
            {secondsLeft <= 60
              ? t('voter.code.resend_wait', { count: secondsLeft })
              : t('voter.code.resend_wait_minutes', { count: Math.ceil(secondsLeft / 60) })}
          </span>
        </ScreenHint>
      )}
      <ScreenHint>{t('voter.code.same_code')}</ScreenHint>
      <ScreenHint>{t('voter.code.spam_hint')}</ScreenHint>
      <VoterActionBar
        secondary={
          <Button variant='outline' size='ballot' onClick={resetFlow} disabled={pending}>
            {t('voter.back')}
          </Button>
        }
        primary={
          // Always a submit button: pressed with a short code it names the missing digits instead of staying silent.
          <Button
            type='submit'
            form={formId}
            size='ballot'
            variant={complete ? undefined : 'off'}
            aria-disabled={complete ? undefined : true}
            loading={pending}
          >
            {t('voter.continue')}
          </Button>
        }
      />
    </VoterScreenFrame>
  )
}
