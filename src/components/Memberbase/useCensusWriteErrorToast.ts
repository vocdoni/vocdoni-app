import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { paymentErrorToastOptions } from '~components/Pricing/payment-errors'
import { useBuyRoomAction } from '~components/Pricing/useBuyRoomAction'
import { useToast } from '~components/Toast'
import { censusWriteErrorMessage } from './censusErrors'

// The error toast for a refused census write: the title says what failed, the description says why.
export const useCensusWriteErrorToast = () => {
  const { t } = useTranslation()
  const toast = useToast()
  const buyRoomAction = useBuyRoomAction()

  return (error: Error, title: ReactNode) => {
    const writeError = censusWriteErrorMessage(t, error)
    toast({
      title,
      description: writeError?.message,
      type: 'error',
      duration: 3000,
      isClosable: true,
      action: buyRoomAction(error),
      ...(writeError?.payment ? paymentErrorToastOptions : {}),
    })
  }
}
