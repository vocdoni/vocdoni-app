import { useEffect } from 'react'
import { usePageContext } from 'vike-react/usePageContext'
import { hasAcceptedCookieConsent } from '~components/Cookies/utils'
import {
  getDefaultPublicLanguage,
  getPersistedPublicLanguageClient,
  getPublicPathLanguageContext,
  localizePublicPath,
  persistPublicLanguagePreferenceClient,
  resolvePreferredPublicLanguageClient,
} from '~i18n/public-language'
import { normalizeLanguages } from '~src/app-env'
import { isOAuthCallbackPath } from '~utils/analytics'

// These redirect hooks run at the Vike page-shell level (the `ssr: false`
// catch-all pages) OUTSIDE the React AppEnvProvider that AppProviders mounts, so
// they read the runtime languages straight from Vike's globalContext — the same
// source the provider is seeded from — instead of useLanguagesEnv(), which would
// throw without a surrounding provider.
const useRedirectLanguages = () => normalizeLanguages(usePageContext().globalContext.appEnv?.LANGUAGES)

const normalizePathname = (pathname: string) => pathname.replace(/\/+$/, '') || '/'
const withLocationSuffix = (url: string) =>
  typeof window === 'undefined' ? url : `${url}${window.location.search}${window.location.hash}`

export const usePreferredPublicLanguageRedirect = ({
  pathname,
  navigate,
}: {
  pathname: string
  navigate?: (url: string) => void
}) => {
  const languages = useRedirectLanguages()
  useEffect(() => {
    if (typeof window === 'undefined') return
    // The callback consumes its single-use flow while a reload would still be on its way; it
    // returns to the flow's own language itself.
    if (isOAuthCallbackPath(pathname)) return

    const supportedLanguages = Object.keys(languages)
    const cookieEnabled = hasAcceptedCookieConsent()
    const { routeLanguage } = getPublicPathLanguageContext(pathname, supportedLanguages)
    const preferredLanguage = getPersistedPublicLanguageClient({
      supportedLanguages,
      storage: window.localStorage,
      cookie: document.cookie,
      cookieEnabled,
    })

    // Nothing chosen: keep the link's language and store nothing. Storing the route language
    // would turn it into a "choice" that reloads later links into it.
    if (!preferredLanguage) return

    persistPublicLanguagePreferenceClient(preferredLanguage, {
      supportedLanguages,
      storage: window.localStorage,
      cookieEnabled,
      document,
      location: window.location,
    })

    if (preferredLanguage === routeLanguage) return

    const redirectTarget = localizePublicPath({
      pathname,
      language: preferredLanguage,
      supportedLanguages,
    })

    if (normalizePathname(window.location.pathname) === normalizePathname(redirectTarget)) return
    ;(navigate ?? ((url: string) => window.location.replace(url)))(withLocationSuffix(redirectTarget))
  }, [navigate, pathname, languages])
}

export const useRootLanguageRedirect = ({ navigate }: { navigate?: (url: string) => void }) => {
  const languages = useRedirectLanguages()
  useEffect(() => {
    if (typeof window === 'undefined') return

    const supportedLanguages = Object.keys(languages)
    const defaultLanguage = getDefaultPublicLanguage(supportedLanguages)
    const cookieEnabled = hasAcceptedCookieConsent()
    const persistedLanguage = getPersistedPublicLanguageClient({
      supportedLanguages,
      storage: window.localStorage,
      cookie: document.cookie,
      cookieEnabled,
    })
    const preferredLanguage =
      persistedLanguage ??
      resolvePreferredPublicLanguageClient({
        supportedLanguages,
        defaultLanguage,
        storage: window.localStorage,
        navigatorLanguages: [...(window.navigator.languages ?? []), window.navigator.language].filter(Boolean),
      })
    const redirectTarget = `/${preferredLanguage}`

    if (persistedLanguage) {
      persistPublicLanguagePreferenceClient(persistedLanguage, {
        supportedLanguages,
        storage: window.localStorage,
        cookieEnabled,
        document,
        location: window.location,
      })
    }

    if (normalizePathname(window.location.pathname) === normalizePathname(redirectTarget)) return
    ;(navigate ?? ((url: string) => window.location.replace(url)))(withLocationSuffix(redirectTarget))
  }, [navigate, languages])
}

export const useLegacyPublicPathRedirect = ({
  pathname,
  navigate,
}: {
  pathname: string
  navigate?: (url: string) => void
}) => {
  const languages = useRedirectLanguages()
  useEffect(() => {
    if (typeof window === 'undefined') return

    const supportedLanguages = Object.keys(languages)
    const cookieEnabled = hasAcceptedCookieConsent()
    const persistedLanguage = getPersistedPublicLanguageClient({
      supportedLanguages,
      storage: window.localStorage,
      cookie: document.cookie,
      cookieEnabled,
    })
    const preferredLanguage = persistedLanguage ?? getDefaultPublicLanguage(supportedLanguages)

    if (persistedLanguage) {
      persistPublicLanguagePreferenceClient(persistedLanguage, {
        supportedLanguages,
        storage: window.localStorage,
        cookieEnabled,
        document,
        location: window.location,
      })
    }

    const redirectTarget = localizePublicPath({
      pathname,
      language: preferredLanguage,
      supportedLanguages,
    })

    if (normalizePathname(window.location.pathname) === normalizePathname(redirectTarget)) return
    ;(navigate ?? ((url: string) => window.location.replace(url)))(withLocationSuffix(redirectTarget))
  }, [navigate, pathname, languages])
}
