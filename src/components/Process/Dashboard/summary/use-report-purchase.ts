import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { certificatePaymentErrorMessage, paymentErrorToastOptions } from '~components/Pricing/payment-errors'
import { useToast } from '~components/Toast'
import { QueryKeys } from '~queries/keys'
import { useProcessPrice } from '~queries/process-price'
import {
  buyOnceCredited,
  clearPendingCertificate,
  isCertificatePending,
  storePendingCertificate,
  useBuySignedCertificate,
  walletShortfall,
} from '~queries/signed-certificate'
import { useWalletAccess, WALLET_TOPUP_MIN_CENTS } from '~queries/wallet'
import { isLegacyProcess } from '~src/types/voting-process'
import type { SummaryModel } from './use-summary-model'

type Step =
  | { name: 'idle' }
  | { name: 'buying' }
  | { name: 'topup'; shortfallCents: number }
  // The top-up is submitted: the purchase is retried until the wallet has it
  | { name: 'waiting' }
  | { name: 'timeout' }

/**
 * Whether the final report of a closed vote is paid (the signed results certificate) and the steps to pay it: a debit
 * from the wallet, after a top-up when it is short. `onPaid` runs once a purchase made here goes through.
 */
export const useReportPurchase = ({ election, canManage, state }: SummaryModel, onPaid: () => void) => {
  const { t } = useTranslation()
  const toast = useToast()
  const queryClient = useQueryClient()
  const buyCertificate = useBuySignedCertificate()
  const { canTopUp: canPay } = useWalletAccess()
  // A legacy vote is a read-only projection the backend cannot price or sell. The add-on is public in the process
  // read, so viewers, who cannot read the price, still get a paid report.
  const included = isLegacyProcess(election) || !!election.addOns?.signedCertificate
  const { price, query } = useProcessPrice(state === 'closed' && canManage && !included ? election.id : null)
  const [bought, setBought] = useState(false)
  const [step, setStep] = useState<Step>(() => ({ name: isCertificatePending(election.id) ? 'waiting' : 'idle' }))

  const settle = () => {
    setBought(true)
    setStep({ name: 'idle' })
    void queryClient.invalidateQueries({ queryKey: QueryKeys.process.price(election.id) })
    void queryClient.invalidateQueries({ queryKey: ['organizations', 'wallet'] })
    onPaid()
  }

  const fail = (error: unknown) => {
    setStep({ name: 'idle' })
    toast({
      type: 'error',
      title: t('votes.downloads.pdf.pay_error', { defaultValue: 'Could not pay for the final report' }),
      description: certificatePaymentErrorMessage(t, error) ?? (error instanceof Error ? error.message : String(error)),
      ...paymentErrorToastOptions,
    })
  }

  const pay = () => {
    setStep({ name: 'buying' })
    buyCertificate(election.id).then(settle, (error) => {
      const shortfallCents = walletShortfall(error)
      if (shortfallCents === undefined) fail(error)
      else setStep({ name: 'topup', shortfallCents })
    })
  }

  // The wait reads these from here, so a render does not restart it
  const latest = useRef({ buyCertificate, settle, fail })
  useEffect(() => {
    latest.current = { buyCertificate, settle, fail }
  })

  useEffect(() => {
    if (step.name !== 'waiting') return
    clearPendingCertificate()
    const controller = new AbortController()
    buyOnceCredited(() => latest.current.buyCertificate(election.id), { signal: controller.signal }).then(
      (outcome) => {
        if (outcome === 'paid') latest.current.settle()
        else if (outcome === 'timeout') setStep({ name: 'timeout' })
      },
      (error) => {
        if (!controller.signal.aborted) latest.current.fail(error)
      }
    )
    return () => controller.abort()
  }, [step.name, election.id])

  return {
    paid: included || bought || price?.signedCertificatePaid === true,
    canPay,
    dueCents: price?.signedCertificateDueCents,
    priceLoading: query.isLoading,
    reloadPrice: () => void query.refetch(),
    step: step.name,
    pay,
    // Set while the wallet is short: the least it takes to pay, within what a top-up accepts
    topUp:
      step.name === 'topup'
        ? {
            shortfallCents: step.shortfallCents,
            amountCents: Math.max(step.shortfallCents, WALLET_TOPUP_MIN_CENTS),
            onStart: () => storePendingCertificate(election.id),
            onDone: () => setStep({ name: 'waiting' }),
            onBack: () => {
              clearPendingCertificate()
              setStep({ name: 'idle' })
            },
          }
        : undefined,
  }
}
