import type { TFunction } from 'i18next'
import { apiErrorDetails, ErrorCode } from '~components/Auth/api'
import { censusGrowthPaymentErrorMessage } from '~components/Pricing/payment-errors'

export type CensusWriteErrorMessage = { message: string; payment: boolean }

// Explains a refused census write (adding, removing or creating members in a census). Undefined when the
// error is none of them, and the caller shows its generic message.
export const censusWriteErrorMessage = (t: TFunction, error: unknown): CensusWriteErrorMessage | undefined => {
  const paymentMessage = censusGrowthPaymentErrorMessage(t, error)
  if (paymentMessage) return { message: paymentMessage, payment: true }
  if (apiErrorDetails(error)?.code === ErrorCode.CensusMemberAlreadySignedFor) {
    return {
      message: t('members.censuses.error.signed', {
        defaultValue:
          "Some of these members already have their ballot in a vote in progress, so they can't leave its census until it ends.",
      }),
      payment: false,
    }
  }
  return undefined
}
