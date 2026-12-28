import { Badge, Box, Float } from '@chakra-ui/react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

// Pins a "Last used" pill to the corner of the sign-in method this browser used last.
export const LastUsed = ({ show, children }: { show: boolean; children: ReactNode }) => {
  const { t } = useTranslation()
  if (!show) return <>{children}</>
  return (
    <Box position='relative'>
      {children}
      <Float placement='top-end' offsetX='10'>
        <Badge variant='subtle'>{t('signin_last_used', { defaultValue: 'Last used' })}</Badge>
      </Float>
    </Box>
  )
}
