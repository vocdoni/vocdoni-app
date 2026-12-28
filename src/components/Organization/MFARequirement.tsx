import { Button, Flex, Switch, Text } from '@chakra-ui/react'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { ApiEndpoints } from '~components/Auth/api'
import { useMFAErrorText } from '~components/Auth/MFACodeForm'
import { isStepUpCancelled, useStepUp } from '~components/Auth/StepUp'
import { useAuth } from '~components/Auth/useAuth'
import { DashboardBox } from '~components/Dashboard/Contents'
import { useToast } from '~components/Toast'
import { ConfirmDialog } from '~components/ui/ConfirmDialog'
import { SectionHeader } from '~components/ui/SectionHeader'
import { useProfile } from '~queries/account'
import { QueryKeys } from '~queries/keys'
import { Routes } from '~routes'
import { sameAddress } from '~utils/address'
import { useMembersWithoutMFA } from './Team'

/** Lets an admin require two-factor authentication from every member of the selected organization. */
export const MFARequirement = () => {
  const { data: profile } = useProfile()
  const { currentAddress } = useAuth()
  const membership = profile?.organizations?.find((org) => sameAddress(org.organization.address, currentAddress))

  // Hidden while the server has no MFA configuration, and for members who are not admins.
  if (!profile?.mfa || !currentAddress || membership?.role.toLowerCase() !== 'admin') return null

  const hasFactor = profile.mfa.totp || profile.mfa.passkeys.length > 0
  return <MFARequirementSwitch address={currentAddress} required={!!membership.mfaRequired} hasFactor={hasFactor} />
}

type MFARequirementSwitchProps = { address: string; required: boolean; hasFactor: boolean }

const MFARequirementSwitch = ({ address, required, hasFactor }: MFARequirementSwitchProps) => {
  const { t } = useTranslation()
  const toast = useToast()
  const errorText = useMFAErrorText()
  const queryClient = useQueryClient()
  const { bearedFetch } = useAuth()
  const withStepUp = useStepUp()
  const withoutMFA = useMembersWithoutMFA()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [pending, setPending] = useState(false)

  const save = async (next: boolean) => {
    setPending(true)
    try {
      const path = ApiEndpoints.OrganizationMFA.replace('{address}', address)
      await withStepUp(() => bearedFetch(path, { method: 'PUT', body: { required: next } }))
      await queryClient.invalidateQueries({ queryKey: QueryKeys.profile })
      toast({
        title: next
          ? t('mfa.org.required_on', { defaultValue: 'Two-factor authentication is now required' })
          : t('mfa.org.required_off', { defaultValue: 'Two-factor authentication is no longer required' }),
        status: 'success',
      })
    } catch (error) {
      if (!isStepUpCancelled(error)) toast({ title: errorText(error), status: 'error' })
    } finally {
      setPending(false)
      setConfirmOpen(false)
    }
  }

  const missing = withoutMFA?.length ?? 0

  return (
    <DashboardBox size='md'>
      <SectionHeader
        title={t('mfa.org.title', { defaultValue: 'Two-factor authentication' })}
        description={t('mfa.org.description', {
          defaultValue: 'When required, members must use a second factor to work in this organization.',
        })}
      />
      <Switch.Root
        checked={required}
        disabled={pending || (!required && !hasFactor)}
        onCheckedChange={({ checked }) => (checked ? setConfirmOpen(true) : save(false))}
      >
        <Switch.HiddenInput />
        <Switch.Control>
          <Switch.Thumb />
        </Switch.Control>
        <Switch.Label>
          {t('mfa.org.switch', { defaultValue: 'Require two-factor authentication for all members' })}
        </Switch.Label>
      </Switch.Root>
      {!required && !hasFactor && (
        <Flex gap='2' align='center' wrap='wrap'>
          <Text textStyle='body-sm' color='fg.muted'>
            {t('mfa.org.own_factor_first', {
              defaultValue: 'Set up two-factor authentication on your own account first.',
            })}
          </Text>
          <Button variant='link' size='sm' asChild>
            <Link to={Routes.dashboard.profile}>
              {t('mfa.org.go_to_account', { defaultValue: 'Go to your account' })}
            </Link>
          </Button>
        </Flex>
      )}
      <ConfirmDialog
        layout='compact'
        tone='primary'
        open={confirmOpen}
        onOpenChange={({ open }) => setConfirmOpen(open)}
        title={t('mfa.org.confirm_title', { defaultValue: 'Require two-factor authentication?' })}
        description={
          missing
            ? t('mfa.org.confirm_missing', {
                count: missing,
                defaultValue_one:
                  '{{count}} member has no second factor yet. They will have to set one up before working here.',
                defaultValue_other:
                  '{{count}} members have no second factor yet. They will have to set one up before working here.',
              })
            : t('mfa.org.confirm_all_set', { defaultValue: 'Every member already has a second factor.' })
        }
        confirmText={t('mfa.org.confirm', { defaultValue: 'Require' })}
        loading={pending}
        onConfirm={() => save(true)}
      />
    </DashboardBox>
  )
}
