import {
  Button,
  FieldRoot as FormControl,
  FieldErrorText as FormErrorMessage,
  FieldLabel as FormLabel,
  HStack,
  Icon,
  Input,
  Text,
  VStack,
} from '@chakra-ui/react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { GoogleIcon, LinkIcon } from '~theme/icons'
import { apiErrorDetails, ApiEndpoints, ErrorCode, getApiErrorMessage } from '~components/Auth/api'
import { useStartOAuth } from '~components/Auth/oauthFlow'
import { isStepUpCancelled, useStepUp } from '~components/Auth/StepUp'
import { useAuth } from '~components/Auth/useAuth'
import { ConfirmDialog } from '~components/ui/ConfirmDialog'
import { PageTitle } from '~components/ui/PageTitle'
import { useToast } from '~components/Toast'
import { OAuthProvider, OAuthProviders } from '~constants'
import { QueryKeys } from '~queries/keys'
import { User, useUpdateProfile } from '~src/queries/account'
import { Routes } from '~src/router/routes'
import { ChangePasswordButton } from './Password'

interface ProfileFormData {
  firstName: string
  lastName: string
  email: string
}

const AccountForm = ({ profile }: { profile?: User }) => {
  const { t } = useTranslation()
  const toast = useToast()
  const updateProfile = useUpdateProfile()
  const queryClient = useQueryClient()
  const { bearedFetch, getBearer } = useAuth()
  const withStepUp = useStepUp()
  const { start: startOAuthFlow, pending: oauthStartPending } = useStartOAuth()
  const navigate = useNavigate()
  const [linkingProvider, setLinkingProvider] = useState<OAuthProvider | null>(null)
  const [unlinkingProvider, setUnlinkingProvider] = useState<OAuthProvider | null>(null)
  // Kept after the dialog closes so its labels don't blank out during the exit animation.
  const [providerToUnlink, setProviderToUnlink] = useState<OAuthProvider | null>(null)
  const [unlinkDialogOpen, setUnlinkDialogOpen] = useState(false)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ProfileFormData>({
    values: profile
      ? {
          firstName: profile.firstName,
          lastName: profile.lastName,
          email: profile.email,
        }
      : undefined,
  })

  const hasPassword = profile?.hasPassword ?? true
  const linkedProviders = useMemo(() => new Set(profile?.providers ?? []), [profile?.providers])

  const providerIcons: Partial<Record<OAuthProvider, typeof GoogleIcon>> = {
    google: GoogleIcon,
  }

  // the tab leaves for Google; the callback route finishes the link and shows the result
  const linkProvider = useMutation({
    mutationFn: (provider: OAuthProvider) => {
      const back = Routes.dashboard.profile
      const targets = { returnTo: back, registeredTo: back, errorTo: back }
      // The token is read per attempt: a step-up in between reissues it.
      return withStepUp(async () => {
        const bearer = getBearer()
        if (!bearer) throw new Error('Missing auth token')
        await startOAuthFlow('link', targets, { bearer, provider })
      })
    },
    onMutate: (provider) => setLinkingProvider(provider),
    onError: (error: Error) => {
      setLinkingProvider(null)
      if (isStepUpCancelled(error)) return
      toast({
        title: t('oauth.link.error', { defaultValue: 'Failed to link provider' }),
        description: getApiErrorMessage(error),
        status: 'error',
      })
    },
  })

  const unlinkProvider = useMutation({
    mutationFn: (provider: OAuthProvider) =>
      withStepUp(() =>
        bearedFetch<void>(ApiEndpoints.OAuthUnlink.replace('{provider}', provider), { method: 'DELETE' })
      ),
    onMutate: (provider) => {
      setUnlinkingProvider(provider)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QueryKeys.profile })
      toast({
        title: t('oauth.unlink.success', { defaultValue: 'Provider unlinked successfully' }),
        status: 'success',
      })
    },
    onError: (error: Error) => {
      if (isStepUpCancelled(error)) return
      toast({
        title: t('oauth.unlink.error', { defaultValue: 'Failed to unlink provider' }),
        description: getApiErrorMessage(error),
        status: 'error',
      })
    },
    onSettled: () => {
      setUnlinkingProvider(null)
    },
  })

  // Accounts without a password (OAuth-only) prove they own the mailbox with an emailed code, then
  // choose the password on the setup page.
  const requestPasswordSetup = useMutation({
    mutationFn: () => withStepUp(() => bearedFetch<void>(ApiEndpoints.PasswordSetup, { method: 'POST' })),
    onSuccess: () => {
      toast({
        title: t('password_setup.request.success', { defaultValue: 'We sent you an email with a code' }),
        type: 'success',
      })
      navigate(Routes.auth.passwordSetup)
    },
    onError: (error: Error) => {
      if (isStepUpCancelled(error)) return
      if (apiErrorDetails(error)?.code === ErrorCode.VerificationMaxAttempts) {
        toast({
          title: t('password_setup.request.sent_recently', {
            defaultValue: 'A code was sent recently, check your email or try again in a minute',
          }),
          type: 'error',
        })
        // the code from the earlier send may still be valid, so let the user type it in
        navigate(Routes.auth.passwordSetup)
        return
      }
      if (apiErrorDetails(error)?.code === ErrorCode.UserAlreadyHasPassword) {
        // set elsewhere (another tab) while this cached profile still says otherwise
        queryClient.invalidateQueries({ queryKey: QueryKeys.profile })
        toast({
          title: t('password_setup.already_set', { defaultValue: 'Your account already has a password' }),
          type: 'info',
        })
        return
      }
      toast({
        title: t('password_setup.request.error', { defaultValue: 'Failed to send the password setup email' }),
        description: getApiErrorMessage(error),
        type: 'error',
      })
    },
  })

  const formatProviderLabel = (provider: string) => provider.charAt(0).toUpperCase() + provider.slice(1)

  const onSubmit = async (data: ProfileFormData) => {
    try {
      await updateProfile.mutateAsync({
        firstName: data.firstName,
        lastName: data.lastName,
      })

      toast({
        title: t('profile.success', { defaultValue: 'Profile updated successfully' }),
        type: 'success',
      })
    } catch (error) {
      toast({
        title: t('profile.error', { defaultValue: 'Failed to update profile' }),
        type: 'error',
      })
    }
  }

  return (
    <>
      <form onSubmit={handleSubmit(onSubmit)}>
        <PageTitle mb='1.5'>{t('account.title', { defaultValue: 'Account Information' })}</PageTitle>
        <Text textStyle='body-sm' color='fg.muted' mb='6'>
          {t('account.subtitle', { defaultValue: 'Update your account details and personal information' })}{' '}
        </Text>
        <VStack gap='8' align='stretch'>
          <HStack>
            <FormControl invalid={!!errors.firstName}>
              <FormLabel fontSize='sm'>{t('name', { defaultValue: 'Name' })}</FormLabel>
              <Input
                {...register('firstName', {
                  required: t('form.error.field_is_required'),
                })}
              />
              <FormErrorMessage>{errors.firstName?.message}</FormErrorMessage>
            </FormControl>
            <FormControl invalid={!!errors.lastName}>
              <FormLabel fontSize='sm'>{t('lastname', { defaultValue: 'Last name' })}</FormLabel>
              <Input
                {...register('lastName', {
                  required: t('form.error.field_is_required'),
                })}
              />
              <FormErrorMessage>{errors.lastName?.message}</FormErrorMessage>
            </FormControl>
          </HStack>

          <FormControl invalid={!!errors.email}>
            <FormLabel fontSize='sm'>{t('email', { defaultValue: 'Email' })}</FormLabel>
            <Input {...register('email')} disabled type='email' />
            <FormErrorMessage>{errors.email?.message}</FormErrorMessage>
          </FormControl>

          <FormControl>
            <FormLabel fontSize='sm'>{t('password', { defaultValue: 'Password' })}</FormLabel>
            {hasPassword ? (
              <HStack gap='2'>
                <Input placeholder={'• • • • • • • •'} type='password' disabled />
                <ChangePasswordButton />
              </HStack>
            ) : (
              <Button
                onClick={() => requestPasswordSetup.mutate()}
                size='sm'
                variant='outline'
                loading={requestPasswordSetup.isPending}
                alignSelf='start'
              >
                {t('password_setup.request.action', { defaultValue: 'Set a password' })}
              </Button>
            )}
          </FormControl>

          <VStack gap='3' align='stretch'>
            <Text textStyle='body-sm' fontWeight='bold'>
              {t('oauth.title', { defaultValue: 'Connect accounts' })}
            </Text>
            {OAuthProviders.map((provider) => {
              const providerLabel = formatProviderLabel(provider)
              const isLinked = linkedProviders.has(provider)
              const isUnlinking = unlinkingProvider === provider && unlinkProvider.isPending
              // useStartOAuth().pending stays true until the page unloads, so the button
              // remains disabled after the mutation resolves but before navigation completes.
              const isLinking = linkingProvider === provider && (linkProvider.isPending || oauthStartPending)
              const linkLabel = t('oauth.link.action', {
                defaultValue: 'Link {{provider}} account',
                provider: providerLabel,
              })
              const unlinkLabel = t('oauth.unlink.action', {
                defaultValue: 'Unlink {{provider}}',
                provider: providerLabel,
              })
              const providerIcon = providerIcons[provider] || LinkIcon

              return (
                <HStack key={provider} justify='space-between' flexWrap='wrap' gap='3'>
                  {isLinked ? (
                    <Button
                      size='sm'
                      variant='danger'
                      onClick={() => {
                        setProviderToUnlink(provider)
                        setUnlinkDialogOpen(true)
                      }}
                      loading={isUnlinking}
                    >
                      <Icon as={providerIcon} /> {unlinkLabel}
                    </Button>
                  ) : (
                    <Button variant='outline' loading={isLinking} onClick={() => linkProvider.mutate(provider)}>
                      <Icon as={providerIcon} /> {linkLabel}
                    </Button>
                  )}
                </HStack>
              )
            })}
          </VStack>

          <Button type='submit' loading={isSubmitting || updateProfile.isPending} alignSelf={'flex-end'}>
            {t('actions.save_changes', { defaultValue: 'Save changes' })}
          </Button>
        </VStack>
      </form>
      <ConfirmDialog
        title={t('oauth.unlink.confirm', {
          defaultValue: `Unlink {{provider}}?`,
          provider: providerToUnlink ? formatProviderLabel(providerToUnlink) : '',
        })}
        confirmText={t('oauth.unlink.action', {
          defaultValue: 'Unlink {{provider}}',
          provider: providerToUnlink ? formatProviderLabel(providerToUnlink) : '',
        })}
        open={unlinkDialogOpen}
        onOpenChange={({ open }) => setUnlinkDialogOpen(open)}
        onConfirm={() => {
          if (providerToUnlink) unlinkProvider.mutate(providerToUnlink)
          setUnlinkDialogOpen(false)
        }}
      />
    </>
  )
}

export default AccountForm
