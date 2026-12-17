import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { clearPublicLanguageCookie, getStoredPublicLanguage, persistPublicLanguageCookie } from '~i18n/public-language'
import { useAppEnv, useLanguagesEnv } from '~src/app-env'
import { isOAuthCallbackPath, OAUTH_CALLBACK_DONE_EVENT } from '~utils/analytics'

import { AlertRoot as Alert, AlertDescription, AlertTitle, Box, Button, HStack, Link } from '@chakra-ui/react'
import { getCookieConsent, hasCookieConsent, initializeGTM, setCookieConsent } from './utils'

export function CookieConsent() {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [mounted, setMounted] = useState(false)
  const { PRIVACY_POLICY_URL: privacyPolicyUrl, GTM_CONTAINER_ID: gtmId } = useAppEnv()
  const supportedLanguages = Object.keys(useLanguagesEnv())

  useEffect(() => {
    setMounted(true)
    const start = () => {
      if (hasCookieConsent()) {
        // User has already made a choice, initialize GTM accordingly
        initializeGTM(getCookieConsent() === 'accepted', gtmId)
      } else {
        // Show the cookie consent banner
        setOpen(true)
      }
    }
    // GTM must not load while the OAuth callback still has its single-use code in the URL
    if (!isOAuthCallbackPath(window.location.pathname)) return start()
    window.addEventListener(OAUTH_CALLBACK_DONE_EVENT, start, { once: true })
    return () => window.removeEventListener(OAUTH_CALLBACK_DONE_EVENT, start)
  }, [gtmId])

  const syncPublicLanguageCookie = () => {
    const storedLanguage = getStoredPublicLanguage({
      supportedLanguages,
      storage: window.localStorage,
    })

    if (!storedLanguage) return

    persistPublicLanguageCookie(storedLanguage, {
      supportedLanguages,
      document,
      location: window.location,
    })
  }

  const handleAccept = () => {
    setCookieConsent(true)
    syncPublicLanguageCookie()
    initializeGTM(true, gtmId)
    setOpen(false)
  }

  const handleReject = () => {
    setCookieConsent(false)
    clearPublicLanguageCookie({
      document,
      location: window.location,
    })
    initializeGTM(false, gtmId)
    setOpen(false)
  }

  // Don't render anything on server-side or if banner is closed
  if (!mounted || !open) return null

  return (
    <Alert
      status='neutral'
      role='dialog'
      aria-label={t('cookies.aria_label', { defaultValue: 'Cookie consent banner' })}
      position='fixed'
      bottom={{ base: '4', md: '6' }}
      left='[50%]'
      transform='translateX(-50%)'
      w='[calc(100% - {sizes.8})]'
      maxW='cookies-consent'
      zIndex='top'
      flexDirection={{ base: 'column', md: 'row' }}
      alignItems={{ base: 'stretch', md: 'center' }}
      justifyContent='space-between'
    >
      <Box>
        <AlertTitle fontSize='md' mb='1'>
          {t('cookies.title', { defaultValue: 'Cookie consent' })}
        </AlertTitle>
        <AlertDescription fontSize='sm'>
          {t('cookies.description', {
            defaultValue:
              'We use cookies and analytics tools to improve your experience and understand how you interact with our website. You can choose to accept or reject cookies.',
          })}{' '}
          <Link href={privacyPolicyUrl} target='_blank' rel='noopener noreferrer'>
            {t('cookies.learnMore', { defaultValue: 'Learn more' })}
          </Link>
        </AlertDescription>
      </Box>

      <HStack justify='end' gap='2'>
        <Button variant='outline' size='sm' onClick={handleReject}>
          {t('cookies.reject', { defaultValue: 'Reject' })}
        </Button>
        <Button size='sm' onClick={handleAccept}>
          {t('cookies.accept', { defaultValue: 'Accept' })}
        </Button>
      </HStack>
    </Alert>
  )
}
