import { Alert, Button, chakra, Field, Input, Stack, Text } from '@chakra-ui/react'
import { androidIntentUrl } from '@vocdoni/api-client'
import { useCertAuth } from '@vocdoni/react-components'
import { useId, useState, type ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { certErrorMessage } from '~components/Process/CertAuth/cert-messages'
import { copyPageLink, processPagePath } from '~components/Process/CertAuth/cert-page'
import { getContactFieldInputProps, getContactFieldLabel } from '~components/Process/Create/VoterAuthentication/fields'
import { buildCspAuthRequest } from '~components/Process/voter/csp/auth-request'
import { useCspAuthContext } from '~components/Process/voter/csp/CspStepsProvider'
import { useAppEnv, useLanguagesEnv } from '~src/app-env'
import { useCertFailureMessage } from '../cert/use-cert-failure'
import { useVoterFlow } from '../flow-context'
import { textOf } from '../format'
import { InlineAction, ScreenHeading, ScreenHelp, ScreenHint, VoterScreenFrame } from '../parts/ScreenParts'
import { VoterActionBar } from '../parts/VoterActionBar'
import { IdentifyIntro } from '../parts/IdentifyIntro'
import { VoterTermsField } from '../parts/VoterTermsField'
import { VoteStatusLine } from '../parts/VoteStatusLine'
import { showsLiveResults } from '../voter-flow'

type CertIdentifyValues = { terms: boolean; contact: string }

/**
 * The screen's step, from the certificate sign-in on this page: `start` (the terms and the certificate button), `redeem`
 * (a code without 2FA is being redeemed), `contact` (a code with 2FA, waiting for the email or phone, or being sent
 * with it), or a refusal (`error`, or `mismatch` which brings the start back).
 */
type Mode = 'start' | 'mismatch' | 'error' | 'redeem' | 'contact'

/** Copies this page's link for the voter's other device or browser, and says whether it worked. */
const CopyLink = () => {
  const { t } = useTranslation()
  const [result, setResult] = useState<'copied' | 'failed' | null>(null)
  return (
    <Stack gap='2'>
      <Button variant='outline' size='ballot' onClick={() => copyPageLink().then(setResult)}>
        {t('csp.cert.copy_link')}
      </Button>
      <Text role='status' textStyle='ballot-hint' color={result === 'failed' ? 'fg.error' : 'fg.muted'}>
        {result === 'copied' && t('csp.cert.link_copied')}
        {result === 'failed' && t('csp.cert.copy_failed')}
      </Text>
    </Stack>
  )
}

/**
 * Identify on a certificate census (board V4VoterWide 1 with a certificate): the terms and the certificate
 * button, which opens the gateway. The gateway's answer comes back to this page and `useCertAuth` redeems it: a code
 * without 2FA at once, one with 2FA asks for its contact first, and a refusal says how to go on.
 */
export const CertIdentifyScreen = ({
  notice,
  navigate,
}: {
  notice?: 'sessionExpired'
  navigate?: (url: string) => void
}) => {
  const { t, i18n } = useTranslation()
  const { election, moved, facts, state, brand, showResults, leaveReceipt } = useVoterFlow()
  const { twoFaFields, setAuthData, setCurrentStep } = useCspAuthContext()
  const twoFactor = twoFaFields.length > 0
  const { CERT_GATEWAY_URL: gatewayUrl } = useAppEnv()
  const supportedLanguages = Object.keys(useLanguagesEnv())
  const cert = useCertAuth({
    gatewayUrl,
    returnUrl: processPagePath(election.id, i18n.language, supportedLanguages),
    language: i18n.language,
    navigate,
  })
  const failureMessage = useCertFailureMessage()
  const formId = useId()
  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isSubmitting },
  } = useForm<CertIdentifyValues>({ defaultValues: { terms: false, contact: '' } })
  const { error } = cert
  const starting = cert.status === 'starting'

  // With 2FA the contact is sent while the status is `redeeming`: the contact step stays on screen until it is sent.
  const mode: Mode =
    cert.status === 'contact' || (cert.status === 'redeeming' && twoFactor)
      ? 'contact'
      : cert.status === 'redeeming'
        ? 'redeem'
        : error?.source === 'gateway'
          ? 'error'
          : error?.source === 'mismatch'
            ? 'mismatch'
            : 'start'
  // A failed redeem keeps the screen on its own "start again" button, with no terms.
  const redeemFailed = error?.source === 'redeem'
  const startMode = (mode === 'start' || mode === 'mismatch') && !redeemFailed
  // Only the gateway's answer carries a code to show: a refused login names its code, a mismatch names none.
  const errorCode = error?.source === 'gateway' ? error.code : error?.source === 'mismatch' ? 'mismatch' : null
  const reference = error?.source === 'gateway' ? error.ref : undefined
  // An in-app browser can't present a certificate, so the way on is the link in the real browser.
  const inApp = !!cert.inApp && (startMode || errorCode === 'no_certificate')
  const showStartForm = startMode && cert.available && !inApp
  const canRetry = !!errorCode && !!error?.canRetry

  const onSubmit = async (values: CertIdentifyValues) => {
    if (mode !== 'contact') {
      await cert.start()
      return
    }
    const destination = buildCspAuthRequest({ contact: values.contact.trim() }, [], twoFaFields)
    const sent = await cert.redeem({ email: destination.email, phone: destination.phone })
    if (!sent) return // shown by the screen: the code is spent, or the contact was refused
    setAuthData({ email: destination.email, phone: destination.phone })
    setCurrentStep(1)
  }

  const unavailable = !cert.available && startMode
  const failure = unavailable
    ? t('csp.cert.unavailable')
    : error?.source === 'start'
      ? certErrorMessage(t, 'generic')
      : redeemFailed
        ? failureMessage(error)
        : errorCode
          ? certErrorMessage(t, errorCode)
          : null

  let primary: ReactNode
  if (redeemFailed) {
    primary = (
      <Button size='ballot' loading={starting} onClick={() => cert.start()}>
        {t('csp.cert.start')}
      </Button>
    )
  } else if (mode === 'redeem') {
    primary = (
      <Button size='ballot' loading>
        {t('csp.cert.start')}
      </Button>
    )
  } else if (mode === 'contact') {
    primary = (
      <Button type='submit' form={formId} size='ballot' loading={isSubmitting}>
        {t('voter.continue')}
      </Button>
    )
  } else if (inApp) {
    primary =
      cert.inApp === 'android' ? (
        <Button asChild size='ballot'>
          <a href={androidIntentUrl()}>{t('csp.cert.in_app.open')}</a>
        </Button>
      ) : undefined
  } else if (showStartForm) {
    primary = (
      <Button type='submit' form={formId} size='ballot' loading={starting} disabled={!cert.ready}>
        {t('csp.cert.start')}
      </Button>
    )
  } else if (canRetry) {
    primary = (
      <Button size='ballot' loading={starting} onClick={() => cert.start()}>
        {t('csp.cert.retry')}
      </Button>
    )
  }

  const contactHint = (
    <ScreenHint>
      {brand.name
        ? t('csp.cert.contact_organization', { organization: brand.name })
        : t('csp.cert.contact_organization_unnamed')}
      {reference && ` ${t('csp.cert.reference', { reference })}`}
    </ScreenHint>
  )

  return (
    <VoterScreenFrame kind='identify'>
      <VoteStatusLine />
      <ScreenHeading focus={moved} mt='2.5'>
        {textOf(election.title as Parameters<typeof textOf>[0])}
      </ScreenHeading>
      <IdentifyIntro
        help={
          <ScreenHelp>
            {mode === 'contact'
              ? t('voter.identify.cert_contact_help')
              : state.checkReceipt
                ? t('voter.results.check_vote')
                : t('voter.identify.cert_help')}
          </ScreenHelp>
        }
      />
      {failure && (
        <Alert.Root status='error' layout='ballot' mt='5' role='alert'>
          <Alert.Content>
            <Alert.Description>{failure}</Alert.Description>
          </Alert.Content>
        </Alert.Root>
      )}
      {notice === 'sessionExpired' && !failure && (
        <Alert.Root status='warning' layout='ballot' mt='5' role='status'>
          <Alert.Content>
            <Alert.Description>{t('voter.identify.session_expired')}</Alert.Description>
          </Alert.Content>
        </Alert.Root>
      )}
      {inApp && (
        <>
          <Alert.Root status='warning' layout='ballot' mt='5'>
            <Alert.Content>
              <Alert.Description>{t('csp.cert.in_app.explanation')}</Alert.Description>
            </Alert.Content>
          </Alert.Root>
          <ScreenHint>{t('csp.cert.in_app.steps')}</ScreenHint>
        </>
      )}
      {mode === 'start' && cert.unanswered && showStartForm && (
        <>
          <Alert.Root status='warning' layout='ballot' mt='5'>
            <Alert.Content>
              <Alert.Description>{t('csp.cert.not_loaded')}</Alert.Description>
            </Alert.Content>
          </Alert.Root>
          <Stack mt='4.5'>
            <CopyLink />
          </Stack>
        </>
      )}
      {mode === 'redeem' && !redeemFailed && (
        <Text role='status' textStyle='ballot-hint' color='fg.muted' mt='5'>
          {t('csp.cert.signing_in')}
        </Text>
      )}
      <chakra.form
        id={formId}
        noValidate
        onSubmit={handleSubmit(onSubmit)}
        display='flex'
        flexDirection='column'
        gap='4.5'
        mt={notice === 'sessionExpired' || failure ? '4.5' : '7'}
      >
        {showStartForm && <VoterTermsField control={control} invalid={!!errors.terms} />}
        {mode === 'contact' && !redeemFailed && (
          <Field.Root size='ballot' invalid={!!errors.contact}>
            <Field.Label>{getContactFieldLabel(t, twoFaFields)}</Field.Label>
            <Input
              size='ballot'
              {...getContactFieldInputProps(twoFaFields)}
              {...register('contact', { required: true, validate: (value) => value.trim() !== '' })}
            />
            {errors.contact && <Field.ErrorText>{t('voter.identify.field_required')}</Field.ErrorText>}
            <Field.HelperText>{t('csp.contact_match_help')}</Field.HelperText>
          </Field.Root>
        )}
      </chakra.form>
      {showStartForm && (
        <>
          <ScreenHint>{t('csp.cert.picker_help')}</ScreenHint>
          <ScreenHint>{t('csp.cert.not_a_certificate')}</ScreenHint>
        </>
      )}
      {error?.kind === 'sticky' && !inApp && <ScreenHint>{t('csp.cert.restart_browser')}</ScreenHint>}
      {errorCode === 'no_certificate' && !inApp && (
        <>
          <ScreenHint>{t('csp.cert.other_device')}</ScreenHint>
          <Stack mt='4.5'>
            <CopyLink />
          </Stack>
        </>
      )}
      {(errorCode || mode === 'contact') && contactHint}
      <VoterActionBar
        secondary={
          inApp ? (
            <CopyLink />
          ) : state.checkReceipt ? (
            <Button variant='outline' size='ballot' onClick={leaveReceipt}>
              {t('voter.back')}
            </Button>
          ) : undefined
        }
        primary={primary}
        note={
          showsLiveResults(facts) ? (
            // data-testid: the e2e observer reaches the live count through this link; its only other handle is copy.
            <InlineAction testId='voter-show-results' onClick={() => showResults(true)}>
              {t('voter.results.show')}
            </InlineAction>
          ) : undefined
        }
      />
    </VoterScreenFrame>
  )
}
