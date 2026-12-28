import { Button, Icon } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router'
import { useAnalytics } from '~components/AnalyticsProvider'
import { useToast } from '~components/Toast'
import { GoogleIcon } from '~theme/icons'
import { AnalyticsEvents } from '~utils/analytics'
import { useStartOAuth } from './oauthFlow'
import { OAUTH_ERROR_TOAST_ID } from './oauthToasts'

type GoogleAuthProps = {
  // where a signed-in user lands, and where a brand-new account goes instead
  successRoute: string
  registeredRoute: string
  leave?: (url: string) => void
}

const GoogleAuth = ({ successRoute, registeredRoute, leave }: GoogleAuthProps) => {
  const { t } = useTranslation()
  const toast = useToast()
  const location = useLocation()
  const { trackEvent } = useAnalytics()
  const { start, pending } = useStartOAuth(leave)

  const onClick = async () => {
    // the page AccountProtectedRoute saved before sending the user to sign in; it stays stored until
    // the callback signs in, so a failed or abandoned attempt leaves it to a password sign-in
    let saved: string | null = null
    try {
      saved = localStorage.getItem('redirectTo')
    } catch {}
    try {
      await start('login', {
        returnTo: saved || successRoute,
        registeredTo: registeredRoute,
        errorTo: location.pathname + location.search,
      })
    } catch (error) {
      console.error('Google sign-in could not start', error)
      trackEvent({ name: AnalyticsEvents.AuthFailed, props: { method: 'google', reason: 'oauth_error' } })
      toast({
        id: OAUTH_ERROR_TOAST_ID,
        status: 'error',
        title: t('oauth.error.title', { defaultValue: 'Google sign-in failed' }),
        description: t('oauth.error.server', { defaultValue: 'Something went wrong. Please try again.' }),
        duration: null,
        isClosable: true,
      })
    }
  }

  return (
    <Button variant='outline' loading={pending} onClick={onClick} w='full'>
      <Icon as={GoogleIcon} />
      {t('signin_google')}
    </Button>
  )
}

export default GoogleAuth
