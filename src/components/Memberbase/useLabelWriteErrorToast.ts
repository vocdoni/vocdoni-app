import { useTranslation } from 'react-i18next'
import { useToast } from '~components/Toast'
import { labelWriteErrorMessage } from './labelErrors'

// The error toast for a refused label write: the title says what failed, the description says why.
export const useLabelWriteErrorToast = () => {
  const { t } = useTranslation()
  const toast = useToast()

  return (error: Error, title: string) => {
    toast({
      title,
      description: labelWriteErrorMessage(t, error),
      type: 'error',
      duration: 3000,
      isClosable: true,
    })
  }
}
