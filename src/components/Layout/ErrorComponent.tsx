import { Button, Flex, type FlexProps, Icon, Text } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { ErrorIcon, RefreshIcon } from '~theme/icons'

export type ErrorComponentProps = {
  error?: unknown
  onRetry?: () => void
} & FlexProps

const getErrorMessage = (error: unknown): string | undefined => {
  if (typeof error === 'string') {
    const trimmed = error.trim()
    return trimmed.length > 0 ? trimmed : undefined
  }
  if (error instanceof Error) {
    const trimmed = error.message.trim()
    return trimmed.length > 0 ? trimmed : undefined
  }
  return undefined
}

const ErrorComponent = ({ error, onRetry, ...props }: ErrorComponentProps) => {
  const { t } = useTranslation()
  const message = getErrorMessage(error) ?? t('error.crash_title')

  return (
    <Flex
      role='alert'
      flexDirection='column'
      gap='4'
      alignItems='center'
      textAlign='center'
      mt='12'
      mb='44'
      px={{
        base: '10',
        sm: '14',
      }}
      {...props}
    >
      <Icon as={ErrorIcon} boxSize='icon.lg' color='fg.muted' aria-hidden='true' />
      <Text textStyle='section-title'>{t('error.loading_page')}</Text>
      <Text color='fg.muted'>{message}</Text>
      {onRetry && (
        <Button variant='outline' onClick={onRetry}>
          <Icon as={RefreshIcon} aria-hidden='true' />
          {t('common.retry')}
        </Button>
      )}
    </Flex>
  )
}

export default ErrorComponent
