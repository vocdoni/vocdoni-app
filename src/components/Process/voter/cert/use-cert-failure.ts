import type { CertAuthFailure } from '@vocdoni/react-components'
import { useTranslation } from 'react-i18next'
import { useCspErrorDetails } from '~components/Process/voter/csp/basics'

/**
 * The voter-facing sentence of a failed certificate redeem. A refused code (40802, 40029) proves nothing about the
 * census: it is spent, expired or bound to another verifier, or the contact does not match.
 */
export const useCertFailureMessage = () => {
  const { t } = useTranslation()
  const details = useCspErrorDetails()
  return (failure: Pick<CertAuthFailure, 'code' | 'cause'>): string => {
    if (failure.code === 'code_refused') return t('csp.cert.errors.code_refused')
    if (failure.code === 'code_refused_contact') return t('csp.cert.errors.code_refused_contact')
    const { message, known } = details(failure.cause)
    if (known) return message
    console.error('Certificate sign-in failed:', failure.cause)
    return t('csp.cert.errors.generic')
  }
}
