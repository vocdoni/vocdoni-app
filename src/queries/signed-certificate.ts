import { ApiErrorCode } from '@vocdoni/api-client'
import type { SignedCertificatePurchaseResponse } from '@vocdoni/api-types'
import { useCallback } from 'react'
import { apiErrorDetails } from '~components/Auth/api'
import { useApiClient } from '~src/providers/ApiClientProvider'
import { defaultSleep, isPermanentFailure, validProcessId } from './process-checkout'

/**
 * Buys the signed results certificate of a published process from the wallet (admin only). Repeating it is safe: the
 * backend debits a process once.
 */
export const useBuySignedCertificate = () => {
  const { client } = useApiClient()

  return useCallback(
    async (processId: string) => client.elections.buySignedCertificate(validProcessId(processId)),
    [client]
  )
}

/** What the wallet lacks to pay, EUR cents, when that is why the purchase was refused (40178). */
export const walletShortfall = (error: unknown): number | undefined => {
  const details = apiErrorDetails(error)
  if (details?.code !== ApiErrorCode.PaymentRequired) return undefined
  const shortfall = (details.data as { shortfallCents?: unknown } | undefined)?.shortfallCents
  return typeof shortfall === 'number' ? shortfall : undefined
}

export type BuyOnceCreditedOptions = {
  intervalMs?: number
  timeoutMs?: number
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>
  now?: () => number
  // Stops retrying (e.g. the view was left); resolves to `undefined`
  signal?: AbortSignal
}

/**
 * Retries the purchase after a top-up until the webhook credits the wallet and the debit goes through. `timeout`
 * means the credit may still land, so callers do not say the payment failed.
 */
export const buyOnceCredited = async (
  buy: () => Promise<SignedCertificatePurchaseResponse>,
  {
    intervalMs = 3000,
    timeoutMs = 2 * 60 * 1000,
    sleep = defaultSleep,
    now = Date.now,
    signal,
  }: BuyOnceCreditedOptions = {}
): Promise<'paid' | 'timeout' | undefined> => {
  const deadline = now() + timeoutMs
  while (!signal?.aborted) {
    try {
      await buy()
      return signal?.aborted ? undefined : 'paid'
    } catch (error) {
      if (walletShortfall(error) === undefined && isPermanentFailure(error)) throw error
    }
    if (now() + intervalMs > deadline) return signal?.aborted ? undefined : 'timeout'
    await sleep(intervalMs, signal)
  }
  return undefined
}

// The process whose top-up was submitted, for the return of a redirect-based payment. The purchase only resumes with
// it, so a link to the return route cannot spend the wallet.
const PENDING_KEY = 'signed-certificate-pending'

// sessionStorage can be blocked (private windows), so every access is guarded
export const storePendingCertificate = (processId: string) => {
  try {
    sessionStorage.setItem(PENDING_KEY, processId)
  } catch {
    // Without storage the return only shows the pay button again
  }
}

export const isCertificatePending = (processId: string): boolean => {
  try {
    return sessionStorage.getItem(PENDING_KEY) === processId
  } catch {
    return false
  }
}

export const clearPendingCertificate = () => {
  try {
    sessionStorage.removeItem(PENDING_KEY)
  } catch {
    // Nothing to clear when storage is unavailable
  }
}
