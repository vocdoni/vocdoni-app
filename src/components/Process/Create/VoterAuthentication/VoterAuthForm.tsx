import {
  Alert,
  Box,
  Button,
  CheckboxCard,
  CheckboxGroup,
  Dialog,
  Flex,
  Grid,
  HStack,
  Icon,
  RadioCard,
  SimpleGrid,
  Stack,
  Text,
} from '@chakra-ui/react'
import { VocdoniApiError } from '@vocdoni/api-client'
import type { TFunction } from 'i18next'
import { useEffect, useRef, useState } from 'react'
import { Controller, useForm, useFormContext, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { ChevronDownIcon, ViewIcon } from '~theme/icons'
import { getApiErrorMessage } from '~components/Auth/api'
import { AUTH_FIELDS, getAuthFieldLabel } from './fields'
import { useToast } from '~components/Toast'
import { DialogHeader } from '~components/ui/DialogHeader'
import { PreviewPane } from '~components/ui/PreviewPane'
import type { Group } from '~src/queries/groups'
import { useAppEnv } from '~src/app-env'
import { isDemoEnvironment } from '~utils/vocdoni-network'
import { buildCensusSpec } from '../census-spec'
import { Census, Process } from '../common'
import { MemberCheck } from './MemberCheck'
import { ProtectionMeter } from './ProtectionLevel'
import { type CensusCheckIssues, certCensusSavable, useCensusCheck } from './useCensusCheck'
import {
  CERT_AUTH_CREDENTIALS,
  CodeMethod,
  countedCredentials,
  fromCensus,
  getCodeTwoFaFields,
  hasAuthConfig,
  MAX_AUTH_FIELDS,
  PASSWORD_CREDENTIAL,
  passwordNeedsAnotherCredential,
  toCensus,
  VoterAuthField,
  VoterAuthFormData,
} from './utils'
import { VoterSignInPreview } from './VoterSignInPreview'

const codeMethods: CodeMethod[] = ['none', 'email', 'sms', 'voter_choice']

// One of the test ranges saas-backend's VOCDONI_SMSTESTPREFIXES sets on TRY (vocdoni-infra releases/try.yaml).
const TRY_SMS_TEST_PREFIX = '+34600000'

const getCodeMethodLabel = (t: TFunction, method: CodeMethod) => {
  switch (method) {
    case 'email':
      return t('voter_auth.code.email_label', { defaultValue: 'Email' })
    case 'sms':
      return t('voter_auth.code.sms_label', { defaultValue: 'SMS' })
    case 'voter_choice':
      return t('voter_auth.code.voter_choice', { defaultValue: 'Email or SMS' })
    default:
      return t('voter_auth.code.none', { defaultValue: 'No code' })
  }
}

const getCodeMethodDescription = (t: TFunction, method: CodeMethod) => {
  switch (method) {
    case 'email':
      return t('voter_auth.code.email_description', {
        defaultValue: 'Sent to the email in your member list.',
      })
    case 'sms':
      return t('voter_auth.code.sms_description', {
        defaultValue: 'Sent to the phone number in your member list.',
      })
    case 'voter_choice':
      return t('voter_auth.code.voter_choice_description', {
        defaultValue: 'Each voter picks where to receive it.',
      })
    default:
      return t('voter_auth.code.none_description', {
        defaultValue: 'Voters sign in with their details only.',
      })
  }
}

const formatList = (language: string, items: string[], type: 'conjunction' | 'disjunction') => {
  try {
    return new Intl.ListFormat(language, { type }).format(items)
  } catch {
    return items.join(', ')
  }
}

/**
 * How the member check names the fields behind each problem, mirroring the
 * backend's rules (saas-backend `aggregateMemberFields`):
 * - missing data: any chosen detail is empty, or ALL the code contacts are, so
 *   "Member Number or Email" (and "both Email and Phone" for voter's choice);
 * - duplicates: the details plus one contact match another member's (either
 *   contact for voter's choice), so "Member Number and Email or Phone".
 */
const describeFields = (t: TFunction, language: string, { credentials, codeMethod, certAuth }: VoterAuthFormData) => {
  // A certificate census also leaves out members whose DNI/NIE is not a valid one.
  const label = (field: string) =>
    certAuth && field === 'nationalId'
      ? t('voter_auth.cert.missing_label', { defaultValue: 'a valid DNI/NIE' })
      : getAuthFieldLabel(t, field)
  const details = credentials.map(label)
  // The backend leaves the password out of duplicate detection, so it never shares a clash.
  const duplicateDetails = credentials
    .filter((field) => field !== PASSWORD_CREDENTIAL)
    .map((field) => getAuthFieldLabel(t, field))
  const contacts = getCodeTwoFaFields(codeMethod).map((field) =>
    field === 'email'
      ? t('csp.fields.email', { defaultValue: 'Email' })
      : t('csp.fields.phone', { defaultValue: 'Phone' })
  )
  const missingContact =
    contacts.length > 1
      ? t('voter_auth.status.both_contacts', {
          defaultValue: 'both {{contacts}}',
          contacts: formatList(language, contacts, 'conjunction'),
        })
      : contacts[0]

  return {
    missing: formatList(language, missingContact ? [...details, missingContact] : details, 'disjunction'),
    duplicate: formatList(
      language,
      contacts.length ? [...duplicateDetails, formatList(language, contacts, 'disjunction')] : duplicateDetails,
      'conjunction'
    ),
    /** The name of one part of the per-field breakdown: an auth field id, or 'contact'. */
    of: (field: string) => (field === 'contact' ? (missingContact ?? field) : label(field)),
  }
}

// Outlined option cards, selected by a single accent border rather than the
// recipe's extra ring, so a selection reads without shouting. A colour too pale
// for the page adds its hairline outside the border.
const optionCardStyles = {
  _checked: { boxShadow: 'shadow.edge.outer', borderColor: 'accent.solid' },
  _hover: { borderColor: 'border.emphasized' },
} as const

type VoterAuthFormProps = {
  census?: Census | null
  group?: Group | null
  onCancel: () => void
  onSave: (census: Census) => void
}

/**
 * The body of the voter sign-in dialog. Holds its own form, seeded from the
 * saved census: it is mounted only while the dialog is open, so closing it
 * discards whatever was not saved, and nothing reaches the process form (and
 * its draft autosave) until Save.
 */
export const VoterAuthForm = ({ census, group, onCancel, onSave }: VoterAuthFormProps) => {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const {
    DISABLE_ANONYMOUS_VOTING: disableAnonymousVoting,
    CERT_GATEWAY_URL: certGatewayUrl,
    VOCDONI_ENVIRONMENT,
  } = useAppEnv()
  const { control: processControl } = useFormContext<Process>()
  const [groupId, anonymousVoting, weightedVote] = useWatch({
    control: processControl,
    name: ['groupId', 'anonymousVoting', 'weightedVote'],
  })

  const { control, watch, setValue } = useForm<VoterAuthFormData>({ defaultValues: fromCensus(census) })
  const credentials = watch('credentials') ?? []
  const codeMethod = watch('codeMethod') ?? 'none'
  const certAuth = watch('certAuth') ?? false
  const values: VoterAuthFormData = { credentials, codeMethod, certAuth }
  // The details ticked before the certificate replaced them, put back if it is unticked.
  const credentialsBeforeCert = useRef<VoterAuthField[] | null>(null)
  const configured = hasAuthConfig(values)
  // A password alone is refused before saving, so the backend never gets a census it would reject.
  const passwordAlone = passwordNeedsAnotherCredential(credentials, codeMethod)

  const spec = buildCensusSpec(
    { groupId, anonymousVoting, weightedVote, census: toCensus(values) },
    disableAnonymousVoting
  )
  const censusCheck = useCensusCheck(spec, { enabled: !passwordAlone })
  const statusRef = useRef<HTMLDivElement>(null)

  const [saving, setSaving] = useState(false)
  const [emptyAttempt, setEmptyAttempt] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const valuesKey = JSON.stringify(values)
  useEffect(() => setEmptyAttempt(false), [valuesKey])

  // Closing the dialog mid-save discards the edit: nothing may be saved after that.
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  // A dimmed previous outcome was computed for the details ticked before the
  // current ones, so while re-checking its labels and wording come from those.
  const settledValues = useRef(values)
  if (censusCheck.status !== 'checking') settledValues.current = values
  const shownValues = censusCheck.status === 'checking' ? settledValues.current : values
  const fieldNames = describeFields(t, i18n.language, shownValues)

  const saveAnyway = (issues: CensusCheckIssues | null) => certAuth && certCensusSavable(issues)

  const groupTitle = group?.isAutoGroup
    ? t('groups_board.auto_group.title', { defaultValue: 'All Members' })
    : group?.title

  const handleSave = async () => {
    // A refused save moves focus to the status line beside the button, which
    // already says why: no separate error message.
    if (!configured) {
      setEmptyAttempt(true)
      statusRef.current?.focus()
      return
    }
    // Save is disabled in this state; this only guards a call that gets past it.
    if (passwordAlone) return

    setSaving(true)
    let checked = true
    try {
      const result = await censusCheck.check()
      if (result.valid === false && !saveAnyway(result.issues)) {
        statusRef.current?.focus()
        return
      }
    } catch (error) {
      // A 400 without member issues means the backend rejected the census itself
      // (e.g. its group is gone): saving would store a census that cannot work.
      if (error instanceof VocdoniApiError && error.status === 400) {
        if (mounted.current) {
          toast({
            title: t('voter_auth.save.failed', { defaultValue: 'Sign-in settings not saved' }),
            description: getApiErrorMessage(error),
            type: 'error',
            duration: 5000,
            isClosable: true,
          })
        }
        return
      }
      // The check itself failed (network, server, permissions): that says
      // nothing about the members, so it must not trap the admin here.
      checked = false
    } finally {
      setSaving(false)
    }

    if (!mounted.current) return
    if (!checked) {
      toast({
        title: t('voter_auth.save.unchecked', { defaultValue: "Saved, but we couldn't check your member list" }),
        type: 'warning',
        duration: 5000,
        isClosable: true,
      })
    }
    onSave(toCensus(values))
  }

  return (
    <>
      <DialogHeader
        px='6'
        pt='5'
        pb='4'
        pe='12'
        borderBottomWidth='hairline'
        gap='0.5'
        title={t('voter_auth.modal.title', { defaultValue: 'How will voters sign in?' })}
        description={
          groupTitle &&
          t('voter_auth.modal.group_summary', {
            defaultValue: '{{group}} · {{count}} members',
            group: groupTitle,
            count: group?.membersCount ?? 0,
          })
        }
      />
      <Dialog.Body p='0'>
        <Grid templateColumns={{ base: '1fr', md: 'minmax(0, 1fr) 20rem', lg: 'minmax(0, 1fr) 22rem' }}>
          <Stack px='6' py='5' gap='6'>
            <Box role='group' aria-labelledby='voter-auth-details-title' aria-describedby='voter-auth-details-help'>
              <Text id='voter-auth-details-title' textStyle='body-sm' fontWeight='semibold'>
                {t('voter_auth.details.heading', { defaultValue: '1. What will voters type?' })}
              </Text>
              <Text id='voter-auth-details-help' textStyle='body-sm' color='fg.muted' mt='1' mb='3'>
                {t('voter_auth.details.description', {
                  defaultValue:
                    'Pick up to {{max}} details from your member list. What voters type must match it exactly.',
                  max: MAX_AUTH_FIELDS,
                })}{' '}
                {t('voter_auth.details.password_not_counted', {
                  defaultValue: 'The password does not count toward that limit.',
                })}{' '}
                {/* A code-only census is valid: say so, or admins assume a detail is required. */}
                {t('voter_auth.details.optional', {
                  defaultValue: 'Optional if you send a one-time code: voters can then sign in with the code alone.',
                })}
              </Text>
              {/* Offered only where a certificate gateway is configured, or to keep showing a saved choice. */}
              {(certGatewayUrl || certAuth) && (
                <Controller
                  name='certAuth'
                  control={control}
                  render={({ field }) => (
                    <CheckboxCard.Root
                      size='sm'
                      mb='3'
                      checked={field.value}
                      disabled={saving}
                      onCheckedChange={({ checked }) => {
                        field.onChange(checked === true)
                        // the certificate proves the national ID: it is the only credential
                        if (checked === true) {
                          credentialsBeforeCert.current = credentials
                          setValue('credentials', [...CERT_AUTH_CREDENTIALS])
                        } else if (credentialsBeforeCert.current) {
                          setValue('credentials', credentialsBeforeCert.current)
                          credentialsBeforeCert.current = null
                        }
                      }}
                      {...optionCardStyles}
                    >
                      <CheckboxCard.HiddenInput />
                      <CheckboxCard.Control px='3' py='2.5' gap='2.5'>
                        <CheckboxCard.Indicator mt='0.5' />
                        <CheckboxCard.Content gap='0.5'>
                          <CheckboxCard.Label fontSize='sm' fontWeight='medium'>
                            {t('voter_auth.cert.label', { defaultValue: 'Digital certificate' })}
                          </CheckboxCard.Label>
                          <CheckboxCard.Description fontSize='xs' color='fg.muted'>
                            {t('voter_auth.cert.description', {
                              defaultValue:
                                'Voters sign in with their Spanish personal certificate (FNMT, idCAT…), which proves their DNI/NIE.',
                            })}{' '}
                            {t('voter_auth.cert.not_a_certificate', {
                              defaultValue:
                                'Voters need a certificate already installed: idCAT Mòbil and Cl@ve are not certificates.',
                            })}
                          </CheckboxCard.Description>
                        </CheckboxCard.Content>
                      </CheckboxCard.Control>
                    </CheckboxCard.Root>
                  )}
                />
              )}
              <Controller
                name='credentials'
                control={control}
                render={({ field }) => (
                  <CheckboxGroup value={field.value} onValueChange={(value) => field.onChange(value)}>
                    <Flex wrap='wrap' gap='2'>
                      {[...AUTH_FIELDS, PASSWORD_CREDENTIAL].map((id: VoterAuthField) => {
                        const checked = field.value.includes(id)
                        // The password is not counted toward the limit (see countedCredentials).
                        const atLimit = id !== PASSWORD_CREDENTIAL && countedCredentials(field.value) >= MAX_AUTH_FIELDS
                        return (
                          <CheckboxCard.Root
                            key={id}
                            value={id}
                            size='sm'
                            flex='0 0 auto'
                            disabled={saving || certAuth || (!checked && atLimit)}
                            {...optionCardStyles}
                          >
                            <CheckboxCard.HiddenInput />
                            <CheckboxCard.Control px='3' py='2' gap='2' alignItems='center'>
                              <CheckboxCard.Indicator />
                              <CheckboxCard.Label fontSize='sm'>{getAuthFieldLabel(t, id)}</CheckboxCard.Label>
                            </CheckboxCard.Control>
                          </CheckboxCard.Root>
                        )
                      })}
                    </Flex>
                  </CheckboxGroup>
                )}
              />
            </Box>

            <Box>
              <Controller
                name='codeMethod'
                control={control}
                render={({ field }) => (
                  <RadioCard.Root
                    name='use2FAMethod'
                    size='sm'
                    disabled={saving}
                    value={field.value}
                    onValueChange={({ value }) => field.onChange(value)}
                    aria-describedby='voter-auth-code-help'
                  >
                    <RadioCard.Label fontSize='sm' fontWeight='semibold'>
                      {t('voter_auth.code.heading', { defaultValue: '2. Also send a one-time code?' })}
                    </RadioCard.Label>
                    <Text id='voter-auth-code-help' textStyle='body-sm' color='fg.muted' mt='1' mb='3'>
                      {t('voter_auth.code.description', {
                        defaultValue:
                          "Before voting, we send a 6-digit code to the voter's email or phone. It proves they own it, so nobody can vote with someone else's details.",
                      })}
                    </Text>
                    <SimpleGrid columns={{ base: 1, sm: 2 }} gap='2'>
                      {codeMethods.map((value) => (
                        <RadioCard.Item key={value} value={value} {...optionCardStyles}>
                          <RadioCard.ItemHiddenInput />
                          <RadioCard.ItemControl px='3' py='2.5' gap='2.5'>
                            <RadioCard.ItemIndicator mt='0.5' />
                            <RadioCard.ItemContent gap='0.5'>
                              <RadioCard.ItemText fontSize='sm' fontWeight='medium'>
                                {getCodeMethodLabel(t, value)}
                              </RadioCard.ItemText>
                              <RadioCard.ItemDescription fontSize='xs' color='fg.muted'>
                                {getCodeMethodDescription(t, value)}
                              </RadioCard.ItemDescription>
                            </RadioCard.ItemContent>
                          </RadioCard.ItemControl>
                        </RadioCard.Item>
                      ))}
                    </SimpleGrid>
                  </RadioCard.Root>
                )}
              />
              {isDemoEnvironment(VOCDONI_ENVIRONMENT) && (codeMethod === 'sms' || codeMethod === 'voter_choice') && (
                <Alert.Root status='info' size='sm' mt='3'>
                  <Alert.Content>
                    <Alert.Description>
                      {t('voter_auth.code.demo_sms_note', {
                        prefix: TRY_SMS_TEST_PREFIX,
                        defaultValue:
                          'In this demo, SMS delivery is limited. Test numbers starting with {{prefix}} always work: their code is the last 6 digits of the number.',
                      })}
                    </Alert.Description>
                  </Alert.Content>
                </Alert.Root>
              )}
              <Box mt='4'>
                <ProtectionMeter credentials={credentials} codeMethod={codeMethod} certAuth={certAuth} />
              </Box>
            </Box>
          </Stack>

          {/* The voter's side on its own backdrop: a different surface, not just a
              hairline, is what makes it read as a separate zone. In dark mode the
              page colour sits one step below the dialog (bg.muted would be brighter). */}
          <PreviewPane>
            {/* On phones the preview would sit two screens below the controls,
                so it folds away behind a toggle there. */}
            <Button
              display={{ base: 'flex', md: 'none' }}
              variant='disclosure'
              size='sm'
              w='full'
              justifyContent='space-between'
              aria-expanded={previewOpen}
              onClick={() => setPreviewOpen((open) => !open)}
            >
              <HStack gap='1.5'>
                <Icon as={ViewIcon} boxSize='icon.sm' />
                {t('voter_auth.preview.title', { defaultValue: 'What voters will see' })}
              </HStack>
              <Icon as={ChevronDownIcon} transform={previewOpen ? 'rotate(180deg)' : undefined} />
            </Button>
            <Box
              display={{ base: previewOpen ? 'block' : 'none', md: 'block' }}
              pt={{ base: '3', md: '0' }}
              position={{ md: 'sticky' }}
              top='5'
            >
              <VoterSignInPreview credentials={credentials} codeMethod={codeMethod} certAuth={certAuth} />
            </Box>
          </PreviewPane>
        </Grid>
      </Dialog.Body>
      <Dialog.Footer
        px='6'
        py='3'
        borderTopWidth='hairline'
        flexDirection={{ base: 'column', md: 'row' }}
        alignItems={{ base: 'stretch', md: 'center' }}
        gap='3'
      >
        <Box id='voter-auth-status' flex='1' minW='0'>
          <MemberCheck
            ref={statusRef}
            status={censusCheck.status}
            issues={censusCheck.issues}
            previous={censusCheck.previous}
            missingFields={fieldNames.missing}
            duplicateFields={fieldNames.duplicate}
            certAuth={shownValues.certAuth}
            missingByField={(censusCheck.status === 'checking'
              ? censusCheck.previous?.missingByField
              : censusCheck.missingByField
            )?.map(({ field, count }) => ({ label: fieldNames.of(field), count }))}
            membersCount={group?.membersCount}
            emptyAttempt={emptyAttempt}
            passwordOnly={passwordAlone}
            onRetry={() => censusCheck.retry()}
          />
        </Box>
        <HStack justify='end' gap='2' flexShrink={0}>
          <Button variant='ghost' onClick={onCancel}>
            {t('actions.cancel', { defaultValue: 'Cancel' })}
          </Button>
          {/* Its label is translated and it is not a form submit, so e2e has no structural handle. */}
          {/* A disabled button leaves the tab order: point it at the status line that says why. */}
          <Button
            onClick={handleSave}
            loading={saving}
            disabled={passwordAlone}
            aria-describedby={passwordAlone ? 'voter-auth-status' : undefined}
            data-testid='voter-auth-save'
          >
            {censusCheck.status === 'invalid' && saveAnyway(censusCheck.issues)
              ? t('voter_auth.save.anyway', { defaultValue: 'Save anyway' })
              : t('voter_auth.save.submit', { defaultValue: 'Save' })}
          </Button>
        </HStack>
      </Dialog.Footer>
    </>
  )
}
