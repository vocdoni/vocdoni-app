import { createContext, PropsWithChildren, useContext, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSaasAccount } from '~components/Account/SaasAccountProvider'
import { useAuth } from '~components/Auth/useAuth'
import { COOKIE_CONSENT_CHANGE_EVENT, getCookieConsent, watchCrossSiteConsent } from '~components/Cookies/utils'
import { useProfile } from '~queries/account'
import { useAppEnv, useLanguagesEnv } from '~src/app-env'
import {
  AnalyticsEvent,
  applyPosthogConsent,
  identifyPosthogUser,
  initializeGTM,
  initializePlausible,
  initializePosthog,
  isOAuthCallbackPath,
  isVotingPath,
  OAUTH_CALLBACK_DONE_EVENT,
  PosthogConsent,
  registerPosthogSuperProperties,
  resetPosthogUser,
  setPosthogOrganization,
  setPosthogSessionRecording,
  trackAnalyticsEvent,
  trackGTMEvent,
  trackPlausibleEvent,
  trackPosthogEvent,
} from '~utils/analytics'

const useAnalyticsProvider = () => {
  const {
    GTM_CONTAINER_ID: gtmContainerId,
    PLAUSIBLE_DOMAIN: plausibleDomain,
    POSTHOG_KEY: posthogKey,
    POSTHOG_HOST: posthogHost,
    ANALYTICS_CLIENT_ID,
    HOME_PROCESS_ID: homeProcessId,
  } = useAppEnv()
  const languagesMap = useLanguagesEnv()
  const analyticsClientId = ANALYTICS_CLIENT_ID?.trim() || undefined
  const { isAuthenticated } = useAuth()
  const { data: profile } = useProfile({ enabled: isAuthenticated })
  const { organization } = useSaasAccount()
  const { i18n } = useTranslation()
  const [consent, setConsent] = useState<PosthogConsent>(() => getCookieConsent())

  // the callback page initializes nothing until it has scrubbed the code from its URL
  const [onOAuthCallback, setOnOAuthCallback] = useState(
    () => typeof window !== 'undefined' && isOAuthCallbackPath(window.location.pathname)
  )
  const pendingOAuthEvents = useRef<AnalyticsEvent[]>([])
  useEffect(() => {
    if (!onOAuthCallback) return
    const done = (e: Event) => {
      pendingOAuthEvents.current = (e as CustomEvent<AnalyticsEvent[]>).detail ?? []
      setOnOAuthCallback(false)
    }
    window.addEventListener(OAUTH_CALLBACK_DONE_EVENT, done)
    return () => window.removeEventListener(OAUTH_CALLBACK_DONE_EVENT, done)
  }, [onOAuthCallback])

  useEffect(() => {
    const syncConsent = () => setConsent(getCookieConsent())
    window.addEventListener(COOKIE_CONSENT_CHANGE_EVENT, syncConsent)
    // The consent cookie has a second writer (vocdoni.io); re-check it on
    // refocus so a revocation made over there stops tracking here mid-session.
    const unwatch = watchCrossSiteConsent()
    return () => {
      window.removeEventListener(COOKIE_CONSENT_CHANGE_EVENT, syncConsent)
      unwatch()
    }
  }, [])

  useEffect(() => {
    // This provider also mounts on the public voting pages (PublicProcessPage
    // renders AppProviders), so the privacy boundary has to gate *every*
    // app-owned sink, not just PostHog: Plausible's init auto-captures a ballot
    // pageview, and the GTM condition below (`/`) is only ever true on the
    // HOME_PROCESS_ID voting homepage, which would inject the container into a
    // ballot. Voting pages are always fresh documents, so checking once at
    // mount is enough.
    const votingRoutes = { homeProcessId, supportedLanguages: Object.keys(languagesMap) }
    if (isVotingPath(window.location.pathname, votingRoutes)) return
    if (onOAuthCallback) return

    if (plausibleDomain) {
      initializePlausible({ domain: plausibleDomain }, analyticsClientId)
    }

    if (gtmContainerId && window.location.pathname === '/') {
      initializeGTM({ gtmId: gtmContainerId }, analyticsClientId)
    }

    if (posthogKey) {
      initializePosthog({
        key: posthogKey,
        host: posthogHost,
        analyticsClientId,
        consent,
        ...votingRoutes,
      })
    }

    // events the OAuth callback held back until the code left the URL
    pendingOAuthEvents.current.splice(0).forEach(trackAnalyticsEvent)
  }, [
    gtmContainerId,
    plausibleDomain,
    posthogKey,
    posthogHost,
    analyticsClientId,
    consent,
    homeProcessId,
    languagesMap,
    onOAuthCallback,
  ])

  useEffect(() => {
    applyPosthogConsent(consent)
  }, [consent])

  // PostHog has not started during the OAuth callback blackout, so the effects below skip it and
  // re-run when it ends.

  // Session replay only for consented, authenticated dashboard users
  useEffect(() => {
    if (onOAuthCallback) return
    setPosthogSessionRecording(consent === 'accepted' && isAuthenticated)
  }, [consent, isAuthenticated, onOAuthCallback])

  // Keep the interface locale attached to every event. The `site` super
  // property that separates this app from vocdoni.io in the shared PostHog
  // project is registered inside initializePosthog, so it cannot miss an init
  // retry the way an effect with i18n-only deps would.
  useEffect(() => {
    if (onOAuthCallback) return
    const locale = i18n.resolvedLanguage || i18n.language
    if (locale) {
      registerPosthogSuperProperties({ locale })
    }
  }, [i18n.resolvedLanguage, i18n.language, onOAuthCallback])

  // Identify dashboard users only after explicit cookie consent; anonymous
  // visitors and voters never get a person profile.
  const identifiedRef = useRef<string | null>(null)
  useEffect(() => {
    if (onOAuthCallback) return
    if (consent !== 'accepted' || !profile?.id || identifiedRef.current === profile.id) return

    const identified = identifyPosthogUser(profile.id, {
      email: profile.email,
      first_name: profile.firstName,
      last_name: profile.lastName,
      organizations_count: profile.organizations?.length,
    })
    if (identified) identifiedRef.current = profile.id
  }, [consent, profile, onOAuthCallback])

  // Unlink the device from the user on logout
  const wasAuthenticatedRef = useRef(false)
  useEffect(() => {
    if (wasAuthenticatedRef.current && !isAuthenticated) {
      resetPosthogUser()
      identifiedRef.current = null
    }
    wasAuthenticatedRef.current = isAuthenticated
  }, [isAuthenticated])

  // Organization-level BI: group profile plus super properties so insights can
  // break down by organization even without the group analytics add-on.
  useEffect(() => {
    if (onOAuthCallback || !organization?.address) return

    setPosthogOrganization(organization.address, {
      // PostHog labels a group by its `name` property; without it every
      // organization shows up as a bare address in insights and group lists.
      name: organization.account?.name?.default,
      type: organization.type,
      country: organization.country,
      size: organization.size,
      created_at: organization.createdAt,
    })
    registerPosthogSuperProperties({
      org_address: organization.address,
      // Duplicated from the group profile on purpose: group properties are only
      // queryable with the group analytics add-on, whereas a super property
      // lands on every event and can always be broken down by.
      org_name: organization.account?.name?.default,
    })
  }, [
    organization?.address,
    organization?.account?.name?.default,
    organization?.type,
    organization?.country,
    organization?.size,
    organization?.createdAt,
    onOAuthCallback,
  ])

  return {
    trackEvent: trackAnalyticsEvent,
    trackPlausibleEvent,
    trackGTMEvent,
    trackPosthogEvent,
  }
}

type AnalyticsContextValue = ReturnType<typeof useAnalyticsProvider>
const AnalyticsContext = createContext<AnalyticsContextValue | null>(null)

export const useAnalytics = () => {
  const context = useContext(AnalyticsContext)
  if (!context) {
    throw new Error('useAnalytics must be used within an AnalyticsProvider')
  }
  return context
}

export const AnalyticsProvider = ({ children }: PropsWithChildren) => {
  const value = useAnalyticsProvider()

  return <AnalyticsContext.Provider value={value}>{children}</AnalyticsContext.Provider>
}
