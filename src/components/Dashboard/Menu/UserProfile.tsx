import {
  Avatar,
  Box,
  Button,
  Flex,
  HStack,
  Icon,
  IconButton,
  Link,
  Popover,
  Text,
  VisuallyHidden,
} from '@chakra-ui/react'
import { useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronsUpDownIcon,
  LogoutIcon,
  OrganizationIcon,
  ProfileIcon,
} from '~theme/icons'
import { Link as ReactRouterLink } from 'react-router'
import { useSaasAccount } from '~components/Account/SaasAccountProvider'
import { useAuth } from '~components/Auth/useAuth'
import { AppearanceSegment } from '~components/Layout/ColorModeSwitcher'
import { LanguageListDashboard } from '~components/Navbar/LanguagesList'
import { useShell } from '~components/Dashboard/Shell/ShellProvider'
import { useIsMobile } from '~components/ui/useIsMobile'
import { Routes } from '~routes'
import { useAppEnv } from '~src/app-env'
import { useProfile } from '~src/queries/account'
import { OrganizationSwitcher } from './OrganizationSwitcher'

type UserProfileProps = {
  // The top bar's account button below `lg`: only the person's initials, the menu opening under it.
  compact?: boolean
}

const UserProfile = ({ compact = false }: UserProfileProps) => {
  const { t } = useTranslation()
  const { logout } = useAuth()
  const { data: profile } = useProfile()
  const { organization } = useSaasAccount()
  const { collapsed: reduced } = useShell()
  const isMobile = useIsMobile()
  const [switchOrg, setSwitchOrg] = useState(false)

  const appEnv = useAppEnv()
  const privacyPolicyUrl = appEnv.PRIVACY_POLICY_URL
  const termsOfServiceUrl = appEnv.TERMS_OF_SERVICE_URL

  const placement = compact ? 'bottom-end' : isMobile ? 'bottom' : 'right-end'
  const avatarSrc = organization?.account?.avatar || ''

  if (!profile) return

  return (
    <Popover.Root positioning={{ placement }}>
      <Popover.Trigger asChild>
        {compact ? (
          // Named by its content, so the initials on screen are part of the name (WCAG 2.5.3, label in name).
          <IconButton colorPalette='gray' variant='ghost' size='xs'>
            <VisuallyHidden>{t('user_menu', 'User menu')}</VisuallyHidden>
            <Avatar.Root size='xs'>
              <Avatar.Fallback name={`${profile.firstName} ${profile.lastName}`} />
            </Avatar.Root>
          </IconButton>
        ) : (
          <Button
            aria-label={reduced ? t('user_menu', 'User menu') : undefined}
            size='xl'
            w='full'
            colorPalette='gray'
            variant='menu-trigger'
            mt='2'
            minW='0'
            // The collapsed sidebar leaves 32px, the avatar's own width.
            px={reduced ? '0' : undefined}
          >
            <Flex alignItems='center' gap='2' w='full'>
              <Avatar.Root size='xs'>
                {avatarSrc ? <Avatar.Image src={avatarSrc} /> : null}
                <Avatar.Fallback name={`${profile.firstName} ${profile.lastName}`} />
              </Avatar.Root>
              {!reduced && (
                <Flex
                  css={{ '--size': 'calc(var(--chakra-sizes-dashboard-menu-expanded) - 7rem)' }}
                  flexDirection='column'
                  justifyContent='start'
                  alignItems='start'
                  gap='0.5'
                  ml='0'
                >
                  <Text fontWeight='light' fontSize='sm' lineHeight='shorter' maxW='var(--size)' truncate>
                    {profile.firstName}
                  </Text>
                  <Text
                    fontWeight='light'
                    fontSize='xs'
                    lineHeight='shorter'
                    color='fg.muted'
                    maxW='var(--size)'
                    truncate
                  >
                    {organization?.account?.name?.default}
                  </Text>
                </Flex>
              )}
              {!reduced && <Icon as={ChevronsUpDownIcon} color='fg.muted' ml='auto' />}
            </Flex>
          </Button>
        )}
      </Popover.Trigger>
      <Popover.Positioner>
        <Popover.Content w='dropdown.identity'>
          <Popover.Header>
            <Box display={'flex'} gap='2' alignItems={'center'} justifyContent={'start'} px='1' py='1.5' mb='1'>
              <Avatar.Root size='sm' borderRadius='md'>
                {avatarSrc ? <Avatar.Image src={avatarSrc} /> : null}
                <Avatar.Fallback name={`${profile.firstName} ${profile.lastName}`} />
              </Avatar.Root>
              <Flex
                css={{ '--size': 'calc(var(--chakra-sizes-dropdown-identity) - 4rem)' }}
                flexDirection='column'
                justifyContent='start'
                gap='0.5'
              >
                <Text
                  fontSize='sm'
                  lineHeight='shorter'
                  textAlign='start'
                  fontWeight='bolder'
                  maxW='var(--size)'
                  truncate
                >
                  {profile.firstName}
                </Text>
                {switchOrg ? (
                  <Button
                    onClick={() => setSwitchOrg(false)}
                    fontSize='xs'
                    h='[unset]'
                    variant='plain'
                    p='0'
                    display='inline'
                    asChild
                  >
                    <Link>
                      <Icon as={ChevronLeftIcon} boxSize='icon.sm' />
                      {t('back')}
                    </Link>
                  </Button>
                ) : (
                  <Text title={profile.email} fontWeight='light' textStyle='caption' maxW='var(--size)' truncate>
                    {profile.email}
                  </Text>
                )}
              </Flex>
            </Box>
          </Popover.Header>
          {switchOrg ? (
            <OrganizationSwitcher />
          ) : (
            <>
              <Popover.Body>
                <Box borderBottom='sm' borderBottomColor='border' py='1'>
                  <Button colorPalette='gray' variant='menu-item' onClick={() => setSwitchOrg(true)}>
                    <Flex alignItems='center' gap='2' w='full'>
                      <Icon as={OrganizationIcon} />
                      <Trans i18nKey={'switch_organization'} />
                      <Icon as={ChevronRightIcon} marginLeft='auto' />
                    </Flex>
                  </Button>
                  <Button colorPalette='gray' variant='menu-item' asChild>
                    <ReactRouterLink to={Routes.dashboard.profile}>
                      <HStack gap='2'>
                        <Icon as={ProfileIcon} />
                        <Trans i18nKey={'user_settings'} />
                      </HStack>
                    </ReactRouterLink>
                  </Button>
                </Box>
                <Box borderBottom='sm' borderBottomColor='border' py='1'>
                  <Text fontWeight='extrabold' textStyle='body-sm' px='2' py='1.5'>
                    {t('preferences', { defaultValue: 'Preferences' })}
                  </Text>
                  <Flex justifyContent='space-between' alignItems='center' flexWrap='wrap' px='2' py='1.5' gap='2'>
                    <Text textStyle='body-sm'>{t('appearance', { defaultValue: 'Appearance' })}</Text>
                    <AppearanceSegment />
                  </Flex>
                  <LanguageListDashboard px={2} py={1.5} />
                </Box>
                <Button colorPalette='gray' variant='menu-item-strong' onClick={logout}>
                  <HStack gap='2'>
                    <Icon as={LogoutIcon} />
                    <Trans i18nKey={'logout'} />
                  </HStack>
                </Button>
              </Popover.Body>
              <Popover.Footer pt='1'>
                <Flex gap='2' alignItems='center' justifyContent='center' w='full'>
                  <Link href={privacyPolicyUrl} target='_blank' rel='noopener noreferrer' size='xs'>
                    <Trans i18nKey='privacy_policy'>Privacy policy</Trans>
                  </Link>
                  <Text textStyle='caption'>•</Text>
                  <Link href={termsOfServiceUrl} target='_blank' rel='noopener noreferrer' size='xs'>
                    <Trans i18nKey='terms_of_service'>Terms of Service</Trans>
                  </Link>
                </Flex>
              </Popover.Footer>
            </>
          )}
        </Popover.Content>
      </Popover.Positioner>
    </Popover.Root>
  )
}

export default UserProfile
