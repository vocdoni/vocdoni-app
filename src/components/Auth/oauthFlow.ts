import { useEffect, useState } from 'react'
import type { OAuthProvider } from '~constants'
import { useLanguageRouting } from '~i18n/LanguageRoutingContext'
import { api, ApiEndpoints, apiErrorDetails, ErrorCode } from './api'

// The PKCE verifier and where to land afterwards, kept in this tab only: the backend redirects
// back to /account/oauth/callback in the same tab, and another tab must not finish this flow.
const FLOW_KEY = 'vocdoni.oauth.flow'
const FLOW_TTL_MS = 10 * 60_000

export type OAuthIntent = 'login' | 'link'

export type OAuthTargets = {
  returnTo: string
  registeredTo: string
  errorTo: string
}

export type OAuthFlow = OAuthTargets & {
  verifier: string
  intent: OAuthIntent
  createdAt: number
  // the route language the flow started in; the targets are relative to it
  language?: string
  // set when the callback reloaded into `language`, so it reloads at most once
  relocated?: boolean
}

const OAUTH_ERROR_SLUGS = [
  'expired',
  'denied',
  'unverified_email',
  'server',
  'link_required',
  'email_mismatch',
  'already_linked',
  'already_linked_self',
  'maintenance',
  'mfa_unavailable',
] as const
export type OAuthErrorSlug = (typeof OAUTH_ERROR_SLUGS)[number]

export const isOAuthErrorSlug = (s: string | null): s is OAuthErrorSlug =>
  !!s && (OAUTH_ERROR_SLUGS as readonly string[]).includes(s)

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')

export const createVerifier = () => base64url(crypto.getRandomValues(new Uint8Array(32)))

export const challengeOf = async (verifier: string) =>
  base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))))

// saveOAuthFlow throws when storage is blocked so startOAuth surfaces the error rather than
// redirecting without a verifier.
export const saveOAuthFlow = (flow: OAuthFlow) => sessionStorage.setItem(FLOW_KEY, JSON.stringify(flow))

// takeOAuthFlow returns the pending flow once; a missing, stale, unreadable, or inaccessible
// entry is null.
export const takeOAuthFlow = (): OAuthFlow | null => {
  let raw: string | null = null
  try {
    raw = sessionStorage.getItem(FLOW_KEY)
    sessionStorage.removeItem(FLOW_KEY)
  } catch {
    return null
  }
  if (!raw) return null
  try {
    const flow = JSON.parse(raw) as OAuthFlow
    if (!flow.verifier || Date.now() - flow.createdAt > FLOW_TTL_MS) return null
    return flow
  } catch {
    return null
  }
}

type StartOptions = {
  bearer?: string
  provider?: OAuthProvider
  language?: string
  leave?: (url: string) => void
}

export const startOAuth = async (
  intent: OAuthIntent,
  targets: OAuthTargets,
  { bearer, provider = 'google', language, leave = (url) => window.location.assign(url) }: StartOptions = {}
) => {
  const verifier = createVerifier()
  saveOAuthFlow({ ...targets, verifier, intent, createdAt: Date.now(), language })
  const endpoint = intent === 'link' ? ApiEndpoints.OAuthLinkStart : ApiEndpoints.OAuthStart
  const headers = new Headers()
  if (bearer) headers.set('Authorization', `Bearer ${bearer}`)
  try {
    const { authorizationURL } = await api<{ authorizationURL: string }>(endpoint.replace('{provider}', provider), {
      method: 'POST',
      body: { codeChallenge: await challengeOf(verifier) },
      headers,
    })
    leave(authorizationURL)
  } catch (error) {
    takeOAuthFlow()
    throw error
  }
}

// useStartOAuth tracks the redirect in flight; a page restored from the back-forward cache
// (the user came back from Google) gets its button back.
export const useStartOAuth = (leave?: (url: string) => void) => {
  const [pending, setPending] = useState(false)
  const language = useLanguageRouting()?.language
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) setPending(false)
    }
    window.addEventListener('pageshow', onShow)
    return () => window.removeEventListener('pageshow', onShow)
  }, [])
  const start = async (intent: OAuthIntent, targets: OAuthTargets, opts: Omit<StartOptions, 'leave'> = {}) => {
    setPending(true)
    try {
      await startOAuth(intent, targets, { ...opts, language, leave })
    } catch (error) {
      setPending(false)
      throw error
    }
  }
  return { start, pending }
}

export const oauthErrorSlug = (error: unknown): OAuthErrorSlug => {
  switch (apiErrorDetails(error)?.code) {
    case ErrorCode.AuthenticationRequired:
      return 'expired'
    case ErrorCode.OAuthLinkRequired:
      return 'link_required'
    case ErrorCode.OAuthEmailMismatch:
      return 'email_mismatch'
    case ErrorCode.ProviderAlreadyLinkedToAnotherAccount:
      return 'already_linked'
    case ErrorCode.ProviderAlreadyLinkedToThisAccount:
      return 'already_linked_self'
    case ErrorCode.Maintenance:
      return 'maintenance'
    case ErrorCode.MFAMethodUnavailable:
      return 'mfa_unavailable'
    default:
      return 'server'
  }
}
