import {
  AlertRoot as Alert,
  AlertIndicator,
  Box,
  Button,
  Flex,
  HStack,
  PinInputControl,
  PinInputInput,
  PinInputRoot,
  Text,
} from '@chakra-ui/react'
import { type ClipboardEvent, useCallback, useEffect, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { useNavigate, useOutletContext } from 'react-router'
import { useResendVerificationMail } from '~components/Auth/authQueries'
import { useAuth } from '~components/Auth/useAuth'
import { useToast } from '~components/Toast'
import { AuthOutletContextType } from '~elements/LayoutAuth'
import { Routes } from '~src/router/routes'
import { PageLoader } from '~components/ui/Loader'
import { UnauthorizedApiError } from './api'

type VerifyFormProps = {
  email: string
  initialCode?: string
  autoSubmit?: boolean
  // Route to navigate to after a successful verification (defaults to the org-creation step).
  nextRoute?: string
}

const VerifyForm = ({
  email,
  initialCode = '',
  autoSubmit = false,
  nextRoute = Routes.auth.organizationCreate,
}: VerifyFormProps) => {
  const toast = useToast()
  const navigate = useNavigate()
  const { t } = useTranslation()
  const [code, setCode] = useState<string[]>(() => Array.from({ length: 6 }, (_, i) => initialCode[i] ?? ''))
  const {
    mailVerify: {
      mutateAsync: verifyAsync,
      isPending: isVerifyPending,
      isError: isVerifyError,
      variables: verifyVariables,
    },
  } = useAuth()

  const codeString = code.join('')
  const complete = code.every((c) => c.trim() !== '')

  const verify = useCallback(async () => {
    try {
      await verifyAsync({ email, code: codeString })
      toast({
        type: 'success',
        title: t('verify_mail.success', { defaultValue: 'Email verified successfully' }),
      })
      navigate(nextRoute)
    } catch (error) {
      const title =
        error instanceof UnauthorizedApiError
          ? t('verify_mail.error_subtitle', {
              defaultValue: 'The code you entered is incorrect. Please try again',
            })
          : error?.message

      toast({
        type: 'error',
        title,
        closable: true,
      })
    }
  }, [codeString, email, verifyAsync, navigate, nextRoute, t, toast])

  // Submits once all 6 characters are there, from the link or typed.
  // The verify mutation outlives this form: a language switch remounts it mid-request, and
  // submitting the same code again would fail as already verified while the first succeeds.
  // Only that exact code is skipped, so a code corrected while a request is pending still goes.
  useEffect(() => {
    if (isVerifyPending && verifyVariables?.code === codeString) return
    if (complete) {
      verify()
    }
  }, [codeString])

  // PinInput silently drops a paste holding anything but letters and digits, and inserts one made
  // in a filled form at the focused box. A whole code always replaces what is there.
  const handlePaste = (event: ClipboardEvent) => {
    const pasted = event.clipboardData.getData('text').replace(/[^a-z0-9]/gi, '')
    if (pasted.length !== 6) return
    event.preventDefault()
    setCode(pasted.split(''))
  }

  // Only for the link's own code: swapping the form out while someone types loses their keystrokes.
  if (autoSubmit && complete && codeString === initialCode && !isVerifyError) {
    return (
      <Box height='[100px]'>
        <PageLoader minHeight='1' />
      </Box>
    )
  }

  return (
    <>
      <HStack width='full' justifyContent='space-between'>
        <PinInputRoot
          value={code}
          onValueChange={({ value, valueAsString }) => {
            const next = Array.isArray(value)
              ? Array.from({ length: 6 }, (_, i) => value[i] ?? '')
              : Array.from({ length: 6 }, (_, i) => (valueAsString ?? '')[i] ?? '')
            setCode(next)
          }}
          type='alphanumeric'
          autoFocus
          count={6}
        >
          <PinInputControl onPasteCapture={handlePaste}>
            {Array.from({ length: 6 }).map((_, index) => (
              <PinInputInput key={index} index={index} />
            ))}
          </PinInputControl>
        </PinInputRoot>
      </HStack>
      <Box>
        <Button
          disabled={code.every((c) => c === '') || (autoSubmit && isVerifyPending)}
          loading={isVerifyPending}
          onClick={verify}
          w='full'
        >
          <Trans i18nKey={'verify.verify_code'}>Verify</Trans>
        </Button>
      </Box>
    </>
  )
}

export const VerificationPending = ({
  email,
  code,
  nextRoute,
}: {
  email: string
  code?: string
  nextRoute?: string
}) => {
  const toast = useToast()
  const { t } = useTranslation()
  const { setTitle, setSubtitle } = useOutletContext<AuthOutletContextType>()
  const {
    mutate: resend,
    isPending: isResendPending,
    isSuccess: isResendSuccess,
  } = useResendVerificationMail({
    onSuccess: () => {
      toast({
        title: t('verify.email_sent', { defaultValue: 'Email sent successfully' }),
        type: 'success',
        duration: 5000,
        closable: true,
      })
    },
    onError: (error) => {
      toast({
        title: t('verify.email_send_failed', { defaultValue: 'Failed to send email' }),
        description: error.message,
        type: 'error',
        duration: 5000,
        closable: true,
      })
    },
  })

  useEffect(() => {
    setTitle(t('verify.account_created_succesfully', { defaultValue: 'Account created successfully!' }))
    setSubtitle(
      t('verify.verification_email_is_sent', {
        defaultValue: 'A verification email has been sent to:',
      })
    )
  }, [setTitle, setSubtitle, t])

  const resendMail = useCallback(() => {
    if (email && !isResendSuccess) {
      resend({ email })
    }
  }, [isResendSuccess, email])

  return (
    <>
      <Flex flexDirection='column' gap='4'>
        <Text fontWeight='bold' textStyle='body'>
          <Trans i18nKey='verify.sent_to_email' values={{ email }}>
            Email sent to {{ email }}
          </Trans>
        </Text>
        <Alert status='info'>
          <AlertIndicator />
          <Text textStyle='body-sm' fontStyle='italic'>
            {t('verify.check_spam_folder', {
              defaultValue: "Please check your spam folder if you don't see the email in your inbox.",
            })}
          </Text>
        </Alert>
        <Text fontWeight='bold' textStyle='body-sm'>
          {t('verify.enter_code', {
            defaultValue: 'Enter the code below to activate your account',
          })}
        </Text>
        <VerifyForm email={email} initialCode={code} autoSubmit={!!code} nextRoute={nextRoute} />
      </Flex>

      {!code && (
        <Button variant={'outline'} loading={isResendPending} onClick={resendMail} mt='6' w='full'>
          <Trans i18nKey={'verify.resend_confirmation_mail'}>Resend Email</Trans>
        </Button>
      )}
    </>
  )
}
