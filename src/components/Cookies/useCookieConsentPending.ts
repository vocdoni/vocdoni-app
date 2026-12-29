import { useEffect, useState } from 'react'
import { COOKIE_CONSENT_CHANGE_EVENT, hasCookieConsent } from './utils'

/** True while the cookie banner waits for an answer, lying over the foot of every page. */
export const useCookieConsentPending = (): boolean => {
  const [pending, setPending] = useState(false)

  useEffect(() => {
    const sync = () => setPending(!hasCookieConsent())
    sync()
    window.addEventListener(COOKIE_CONSENT_CHANGE_EVENT, sync)
    return () => window.removeEventListener(COOKIE_CONSENT_CHANGE_EVENT, sync)
  }, [])

  return pending
}
