import {
  Box,
  Button,
  Checkbox,
  Clipboard,
  Code,
  FieldLabel,
  FieldRoot,
  Flex,
  Input,
  QrCode,
  SimpleGrid,
  Stack,
  Text,
} from '@chakra-ui/react'
import { ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { apiErrorDetails, ErrorCode } from '~components/Auth/api'
import { MFACodeForm, useMFAErrorText } from '~components/Auth/MFACodeForm'
import { MFADialog } from '~components/Auth/MFADialog'
import { isStepUpCancelled } from '~components/Auth/StepUp'
import { isPasskeyCancelled, passkeysSupported } from '~components/Auth/webauthn'
import { DashboardBox } from '~components/Dashboard/Contents'
import { downloadText } from '~components/Process/voter/receipt'
import { useToast } from '~components/Toast'
import { ConfirmDialog } from '~components/ui/ConfirmDialog'
import { SectionHeader } from '~components/ui/SectionHeader'
import { MFAStatus, Passkey, useProfile } from '~queries/account'
import { TotpEnrollment, useMFAActions } from '~queries/mfa'
import { AddIcon, DownloadFileIcon } from '~theme/icons'

type Confirm = { title: string; description: string; confirmText: string; action: () => Promise<unknown> }

// Go's zero time stands for "never".
const formatDate = (value: string | undefined, language: string) => {
  const date = value ? new Date(value) : undefined
  return date && date.getUTCFullYear() > 1 ? date.toLocaleDateString(language, { dateStyle: 'medium' }) : undefined
}

/** Second factors of the signed-in account: authenticator app, passkeys and recovery codes. */
export const AccountSecurity = () => {
  const { t } = useTranslation()
  const { data: profile } = useProfile()
  const [unavailable, setUnavailable] = useState(false)

  // The profile carries no MFA status while the server has no MFA configuration.
  if (!profile?.mfa) return null

  return (
    <DashboardBox size='md'>
      <SectionHeader
        title={t('mfa.security.title', { defaultValue: 'Security' })}
        description={t('mfa.security.description', {
          defaultValue: 'Add a second step to your sign-in, so your password alone is not enough to get in.',
        })}
      />
      {unavailable ? (
        <Text textStyle='body-sm' color='fg.muted'>
          {t('mfa.error.not_configured', {
            defaultValue: 'Two-factor authentication is not available right now. Try again later.',
          })}
        </Text>
      ) : (
        <SecurityFactors mfa={profile.mfa} onUnavailable={() => setUnavailable(true)} />
      )}
    </DashboardBox>
  )
}

const SecurityFactors = ({ mfa, onUnavailable }: { mfa: MFAStatus; onUnavailable: () => void }) => {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const errorText = useMFAErrorText()
  const actions = useMFAActions()
  const [busy, setBusy] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [enrollment, setEnrollment] = useState<TotpEnrollment | null>(null)
  const [addingPasskey, setAddingPasskey] = useState(false)
  const [codes, setCodes] = useState<string[] | null>(null)
  const hasFactor = mfa.totp || mfa.passkeys.length > 0

  const failed = (error: unknown) => {
    if (isStepUpCancelled(error) || isPasskeyCancelled(error)) return
    if (apiErrorDetails(error)?.code === ErrorCode.MFAUnavailable) return onUnavailable()
    toast({ title: errorText(error), status: 'error' })
  }

  // Runs one change at a time and reports its failure; resolves with undefined when it failed.
  const run = async <T,>(key: string, action: () => Promise<T>) => {
    if (busy) return undefined
    setBusy(key)
    try {
      return await action()
    } catch (error) {
      failed(error)
      return undefined
    } finally {
      setBusy(null)
    }
  }

  const askConfirm = (value: Confirm) => {
    setConfirm(value)
    setConfirmOpen(true)
  }

  const startTotp = async () => {
    const started = await run('totp', actions.startTotp)
    if (started) setEnrollment(started)
  }

  const removeTotp = () =>
    askConfirm({
      title: t('mfa.security.totp_remove_title', { defaultValue: 'Remove the authenticator app?' }),
      description: t('mfa.security.totp_remove_description', {
        defaultValue: 'Its codes will stop working for signing in to this account.',
      }),
      confirmText: t('mfa.security.remove', { defaultValue: 'Remove' }),
      action: actions.removeTotp,
    })

  const removePasskey = (passkey: Passkey) =>
    askConfirm({
      title: t('mfa.security.passkey_remove_title', { defaultValue: 'Remove this passkey?' }),
      description: t('mfa.security.passkey_remove_description', {
        defaultValue: '"{{name}}" will stop working for signing in to this account.',
        name: passkey.name,
      }),
      confirmText: t('mfa.security.remove', { defaultValue: 'Remove' }),
      action: () => actions.removePasskey(passkey.id),
    })

  const regenerateCodes = () =>
    askConfirm({
      title: t('mfa.security.codes_regenerate_title', { defaultValue: 'Generate new recovery codes?' }),
      description: t('mfa.security.codes_regenerate_description', {
        defaultValue: 'Your current recovery codes will stop working.',
      }),
      confirmText: t('mfa.security.codes_regenerate', { defaultValue: 'Generate new codes' }),
      action: async () => setCodes((await actions.regenerateCodes()).recoveryCodes),
    })

  const onConfirm = async () => {
    if (!confirm) return
    await run('confirm', confirm.action)
    setConfirmOpen(false)
  }

  const totpStatus = !mfa.totp
    ? t('mfa.security.off', { defaultValue: 'Off' })
    : mfa.totpDisabled
      ? t('mfa.security.totp_paused', {
          defaultValue: 'Paused after too many wrong codes. Sign in with a passkey or a recovery code to turn it on.',
        })
      : t('mfa.security.on', { defaultValue: 'On' })

  return (
    <Stack gap='6'>
      <FactorRow
        title={t('mfa.security.totp_title', { defaultValue: 'Authenticator app' })}
        status={totpStatus}
        action={
          mfa.totp ? (
            <Button variant='outline' size='sm' loading={busy === 'totp'} onClick={removeTotp}>
              {t('mfa.security.remove', { defaultValue: 'Remove' })}
            </Button>
          ) : (
            <Button size='sm' loading={busy === 'totp'} onClick={startTotp}>
              {t('mfa.security.totp_setup', { defaultValue: 'Set up' })}
            </Button>
          )
        }
      />

      <Stack gap='3'>
        <FactorRow
          title={t('mfa.security.passkeys_title', { defaultValue: 'Passkeys' })}
          status={
            mfa.passkeys.length
              ? t('mfa.security.passkeys_count', {
                  count: mfa.passkeys.length,
                  defaultValue_one: '{{count}} passkey',
                  defaultValue_other: '{{count}} passkeys',
                })
              : t('mfa.security.off', { defaultValue: 'Off' })
          }
          action={
            passkeysSupported() && (
              <Button size='sm' variant='outline' loading={busy === 'passkey'} onClick={() => setAddingPasskey(true)}>
                <AddIcon />
                {t('mfa.security.passkey_add', { defaultValue: 'Add a passkey' })}
              </Button>
            )
          }
        />
        {mfa.passkeys.map((passkey) => (
          <Flex key={passkey.id} justify='space-between' align='center' gap='3' ps='4'>
            <Box>
              <Text textStyle='body-sm' fontWeight='medium'>
                {passkey.name}
              </Text>
              <Text textStyle='body-xs' color='fg.muted'>
                {t('mfa.security.passkey_dates', {
                  defaultValue: 'Added {{created}}. Last used: {{used}}',
                  created: formatDate(passkey.createdAt, i18n.language),
                  used:
                    formatDate(passkey.lastUsedAt, i18n.language) ??
                    t('mfa.security.passkey_never_used', { defaultValue: 'never' }),
                })}
              </Text>
            </Box>
            <Button variant='ghost' size='sm' onClick={() => removePasskey(passkey)}>
              {t('mfa.security.remove', { defaultValue: 'Remove' })}
            </Button>
          </Flex>
        ))}
      </Stack>

      {hasFactor && (
        <FactorRow
          title={t('mfa.security.codes_title', { defaultValue: 'Recovery codes' })}
          status={t('mfa.security.codes_left', {
            count: mfa.recoveryCodesLeft,
            defaultValue_one: '{{count}} code left',
            defaultValue_other: '{{count}} codes left',
          })}
          action={
            <Button variant='outline' size='sm' onClick={regenerateCodes}>
              {t('mfa.security.codes_regenerate', { defaultValue: 'Generate new codes' })}
            </Button>
          }
        />
      )}

      <ConfirmDialog
        layout='compact'
        tone='danger'
        open={confirmOpen}
        onOpenChange={({ open }) => setConfirmOpen(open)}
        title={confirm?.title}
        description={confirm?.description}
        confirmText={confirm?.confirmText}
        loading={busy === 'confirm'}
        onConfirm={onConfirm}
      />
      <TotpSetupDialog
        enrollment={enrollment}
        onClose={() => setEnrollment(null)}
        onDone={(recoveryCodes) => {
          setEnrollment(null)
          if (recoveryCodes?.length) setCodes(recoveryCodes)
        }}
      />
      <AddPasskeyDialog
        open={addingPasskey}
        pending={busy === 'passkey'}
        onClose={() => setAddingPasskey(false)}
        onAdd={async (name) => {
          const added = await run('passkey', () => actions.addPasskey(name))
          if (!added) return
          setAddingPasskey(false)
          if (added.recoveryCodes?.length) setCodes(added.recoveryCodes)
        }}
      />
      <RecoveryCodesDialog codes={codes} onDone={() => setCodes(null)} />
    </Stack>
  )
}

const FactorRow = ({ title, status, action }: { title: string; status: string; action?: ReactNode }) => (
  <Flex justify='space-between' align='center' gap='4' wrap='wrap'>
    <Box flex='1' minW='0'>
      <Text fontWeight='medium'>{title}</Text>
      <Text textStyle='body-sm' color='fg.muted'>
        {status}
      </Text>
    </Box>
    {action}
  </Flex>
)

type TotpSetupDialogProps = {
  enrollment: TotpEnrollment | null
  onClose: () => void
  onDone: (recoveryCodes?: string[]) => void
}

// The secret lives only in this dialog's props: it is never stored, and closing the dialog drops it.
const TotpSetupDialog = ({ enrollment, onClose, onDone }: TotpSetupDialogProps) => {
  const { t } = useTranslation()
  const { confirmTotp } = useMFAActions()

  return (
    <MFADialog
      open={!!enrollment}
      onClose={onClose}
      title={t('mfa.security.totp_setup_title', { defaultValue: 'Set up your authenticator app' })}
      description={t('mfa.security.totp_setup_description', {
        defaultValue: 'Scan the QR code with your authenticator app, or type in the key. Then enter the code it shows.',
      })}
    >
      {enrollment && (
        <Stack gap='5' align='center'>
          <QrCode.Root value={enrollment.uri} size='lg'>
            <QrCode.Frame>
              <QrCode.Pattern />
            </QrCode.Frame>
          </QrCode.Root>
          <Stack gap='1' align='center'>
            <Text textStyle='body-xs' color='fg.muted'>
              {t('mfa.security.totp_secret', { defaultValue: 'Setup key' })}
            </Text>
            <Code wordBreak='break-all'>{enrollment.secret}</Code>
          </Stack>
          <Box w='full'>
            <MFACodeForm
              methods={['otp']}
              onCode={async (_, code) => onDone((await confirmTotp(code)).recoveryCodes)}
            />
          </Box>
        </Stack>
      )}
    </MFADialog>
  )
}

type AddPasskeyDialogProps = {
  open: boolean
  pending: boolean
  onClose: () => void
  onAdd: (name: string) => void
}

const AddPasskeyDialog = ({ open, pending, onClose, onAdd }: AddPasskeyDialogProps) => {
  const { t } = useTranslation()
  const [name, setName] = useState('')

  return (
    <MFADialog
      open={open}
      onClose={onClose}
      title={t('mfa.security.passkey_add', { defaultValue: 'Add a passkey' })}
      description={t('mfa.security.passkey_add_description', {
        defaultValue: 'Your device will ask you to create a passkey with your fingerprint, face or screen lock.',
      })}
      footer={
        <Button loading={pending} onClick={() => onAdd(name)}>
          {t('mfa.security.continue', { defaultValue: 'Continue' })}
        </Button>
      }
    >
      <FieldRoot>
        <FieldLabel>{t('mfa.security.passkey_name', { defaultValue: 'Name (optional)' })}</FieldLabel>
        <Input
          value={name}
          maxLength={64}
          placeholder={t('mfa.security.passkey_name_placeholder', { defaultValue: 'e.g. Work laptop' })}
          onChange={(e) => setName(e.target.value)}
        />
      </FieldRoot>
    </MFADialog>
  )
}

// Shown once: the codes are only in memory until the user confirms they saved them.
const RecoveryCodesDialog = ({ codes, onDone }: { codes: string[] | null; onDone: () => void }) => {
  const { t } = useTranslation()
  const [saved, setSaved] = useState(false)
  const text = codes?.join('\n') ?? ''

  const done = () => {
    setSaved(false)
    onDone()
  }

  return (
    <MFADialog
      open={!!codes}
      onClose={done}
      dismissible={false}
      title={t('mfa.security.codes_dialog_title', { defaultValue: 'Save your recovery codes' })}
      description={t('mfa.security.codes_dialog_description', {
        defaultValue: 'Each code works once if you lose your second factor. They are shown only now: keep them safe.',
      })}
      footer={
        <Button disabled={!saved} onClick={done}>
          {t('mfa.security.done', { defaultValue: 'Done' })}
        </Button>
      }
    >
      <Stack gap='4'>
        <SimpleGrid columns={2} gap='2' as='ul' listStyleType='none'>
          {codes?.map((code) => (
            <Code as='li' key={code} justifyContent='center'>
              {code}
            </Code>
          ))}
        </SimpleGrid>
        <Flex gap='2' wrap='wrap'>
          <Clipboard.Root value={text}>
            <Clipboard.Trigger asChild>
              <Button size='sm' variant='subtle'>
                <Clipboard.Indicator />
                {t('mfa.security.codes_copy', { defaultValue: 'Copy' })}
              </Button>
            </Clipboard.Trigger>
          </Clipboard.Root>
          <Button size='sm' variant='subtle' onClick={() => downloadText('vocdoni-recovery-codes.txt', `${text}\n`)}>
            <DownloadFileIcon />
            {t('mfa.security.codes_download', { defaultValue: 'Download' })}
          </Button>
        </Flex>
        <Checkbox.Root checked={saved} onCheckedChange={({ checked }) => setSaved(checked === true)}>
          <Checkbox.HiddenInput />
          <Checkbox.Control />
          <Checkbox.Label>{t('mfa.security.codes_saved', { defaultValue: 'I saved these codes' })}</Checkbox.Label>
        </Checkbox.Root>
      </Stack>
    </MFADialog>
  )
}
