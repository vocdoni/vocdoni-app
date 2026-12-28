import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { PageLoader } from '~components/ui/Loader'
import { useToast } from '~components/Toast'
import { useLanguageRouting } from '~i18n/LanguageRoutingContext'
import { localizePublicPath } from '~i18n/public-language'
import { useLanguagesEnv } from '~src/app-env'
import { QueryKeys } from '~src/queries/keys'
import { Routes } from '~src/router/routes'
import { AnalyticsEvent, AnalyticsEvents, OAUTH_CALLBACK_DONE_EVENT, rememberSignupMethod } from '~utils/analytics'
import { safeAppPath } from '~utils/url'
import { api, ApiEndpoints } from './api'
import { isOAuthErrorSlug, oauthErrorSlug, OAuthErrorSlug, saveOAuthFlow, takeOAuthFlow } from './oauthFlow'
import { setLastSignInMethod } from './lastSignIn'
import { isMFAChallenge, MFAChallenge, MFASession } from './mfa'
import { MFAChallengeStep } from './MFAChallengeStep'
import { useAuth } from './useAuth'

type ExchangeResponse = { token: string; expirity: string; registered: boolean; linked: boolean } | MFAChallenge

type PendingMFA = {
  challenge: MFAChallenge
  verified: (session: MFASession) => void
  restart: () => void
  back: () => void
}

type OAuthCallbackProps = {
  relocate?: (url: string) => void
}

const OAuthCallback = ({ relocate = (url) => window.location.replace(url) }: OAuthCallbackProps) => {
  const { t } = useTranslation()
  const toast = useToast()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { setSession, refreshAddresses, bearedFetch, isAuthenticated } = useAuth()
  const routeLanguage = useLanguageRouting()?.language
  const supportedLanguages = Object.keys(useLanguagesEnv())
  // StrictMode runs effects twice; the flow and the code are single-use
  const ran = useRef(false)
  const [mfa, setMfa] = useState<PendingMFA | null>(null)

  // explicit keys so the translation extractor finds every message
  const messages: Record<OAuthErrorSlug, string> = {
    expired: t('oauth.error.expired', {
      defaultValue: 'The sign-in took too long or was opened in another tab. Please try again.',
    }),
    denied: t('oauth.error.denied', { defaultValue: 'Google sign-in was cancelled.' }),
    unverified_email: t('oauth.error.unverified_email', { defaultValue: 'Your Google account email is not verified.' }),
    server: t('oauth.error.server', { defaultValue: 'Something went wrong. Please try again.' }),
    link_required: t('oauth.error.link_required', {
      defaultValue:
        'An account with this email already exists. Sign in with your password and link Google from your Account page.',
    }),
    email_mismatch: t('oauth.error.email_mismatch', {
      defaultValue: 'That Google account uses a different email than this account.',
    }),
    already_linked: t('oauth.error.already_linked', {
      defaultValue: 'That Google account is already linked to another account.',
    }),
    already_linked_self: t('oauth.error.already_linked_self', {
      defaultValue: 'Google is already linked to this account.',
    }),
    maintenance: t('oauth.error.maintenance', {
      defaultValue: 'We are under scheduled maintenance. Please try again in a few minutes.',
    }),
    mfa_unavailable: t('oauth.error.mfa_unavailable', {
      defaultValue: 'Your account has no usable second factor left. Contact support to recover access.',
    }),
  }

  useEffect(() => {
    if (ran.current) return
    ran.current = true
    const flow = takeOAuthFlow()
    // The server picks the callback's language, so reload into the one the flow's targets are
    // relative to, keeping the flow and the code for that page.
    if (
      flow?.language &&
      !flow.relocated &&
      routeLanguage &&
      flow.language !== routeLanguage &&
      supportedLanguages.includes(flow.language)
    ) {
      try {
        saveOAuthFlow({ ...flow, relocated: true })
        const { pathname, hash } = window.location
        return relocate(localizePublicPath({ pathname, language: flow.language, supportedLanguages }) + hash)
      } catch {}
    }
    const params = new URLSearchParams(window.location.hash.slice(1))
    window.history.replaceState(window.history.state, '', window.location.pathname)
    // analytics stay off on this page until the done event, which carries these to them
    const events: AnalyticsEvent[] = []

    // A lazy target route commits the URL only once its chunk loads; until then the sinks would
    // still see the callback page, so the done event waits for the navigation to finish.
    const finish = (to: string) => {
      void Promise.resolve(navigate(safeAppPath(to, Routes.dashboard.base), { replace: true })).then(() =>
        window.dispatchEvent(new CustomEvent(OAUTH_CALLBACK_DONE_EVENT, { detail: events }))
      )
    }
    const fail = (slug: OAuthErrorSlug, to: string) => {
      if (flow?.intent !== 'link') {
        events.push({ name: AnalyticsEvents.AuthFailed, props: { method: 'google', reason: slug } })
      }
      toast({
        status: 'error',
        title:
          flow?.intent === 'link'
            ? t('oauth.link.error', { defaultValue: 'Failed to link provider' })
            : t('oauth.error.title', { defaultValue: 'Google sign-in failed' }),
        description: messages[slug],
      })
      finish(to)
    }

    // No stored flow: a signed-in user revisiting the bare callback (Back after success) is sent on
    // silently; a returning code or error means the flow expired, e.g. a slow link at Google.
    if (!flow) {
      const returned = params.has('code') || params.has('error')
      if (isAuthenticated && !returned) return finish(Routes.dashboard.base)
      return fail('expired', isAuthenticated ? Routes.dashboard.base : Routes.auth.signIn)
    }
    const errorParam = params.get('error')
    const code = params.get('code')
    if (errorParam || !code) return fail(isOAuthErrorSlug(errorParam) ? errorParam : 'server', flow.errorTo)

    // only a link proves the signed-in user to the backend; a login sends no bearer
    const exchange =
      flow.intent === 'link'
        ? bearedFetch<ExchangeResponse>(ApiEndpoints.OAuthExchange, {
            method: 'POST',
            body: { code, codeVerifier: flow.verifier },
          })
        : api<ExchangeResponse>(ApiEndpoints.OAuthExchange, {
            method: 'POST',
            body: { code, codeVerifier: flow.verifier },
          })
    const signedIn = (resp: { registered?: boolean; linked?: boolean }) => {
      setLastSignInMethod('google')
      void refreshAddresses()
      // the saved page is used now; left stored it would hijack a later password sign-in
      try {
        localStorage.removeItem('redirectTo')
      } catch {}
      if (resp.registered) {
        events.push({ name: AnalyticsEvents.AccountSignup, props: { method: 'google' } })
        rememberSignupMethod('google')
        return finish(flow.registeredTo)
      }
      events.push({ name: AnalyticsEvents.UserLoggedIn, props: { method: 'google' } })
      if (resp.linked) {
        toast({
          status: 'info',
          title: t('oauth.linked_existing', { defaultValue: 'Google is now linked to your existing account.' }),
        })
      }
      finish(flow.returnTo)
    }
    exchange
      .then((resp) => {
        // a sign-in to an account with a second factor: no session until the second step
        if (isMFAChallenge(resp)) {
          return setMfa({
            challenge: resp,
            verified: (session) => {
              setSession({ token: session.token, expirity: session.expirity })
              signedIn(session)
            },
            restart: () => {
              setMfa(null)
              fail('expired', flow.errorTo)
            },
            back: () => {
              setMfa(null)
              finish(flow.errorTo)
            },
          })
        }
        setSession({ token: resp.token, expirity: resp.expirity })
        if (flow.intent === 'link') {
          queryClient.invalidateQueries({ queryKey: QueryKeys.profile })
          toast({ status: 'success', title: t('oauth.link.success', { defaultValue: 'Provider linked successfully' }) })
          return finish(flow.returnTo)
        }
        signedIn(resp)
      })
      .catch((error) => fail(oauthErrorSlug(error), flow.errorTo))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (mfa) {
    return (
      <MFAChallengeStep challenge={mfa.challenge} onVerified={mfa.verified} onRestart={mfa.restart} onBack={mfa.back} />
    )
  }

  return <PageLoader>{t('oauth.callback.loading', { defaultValue: 'Signing you in…' })}</PageLoader>
}

export default OAuthCallback
