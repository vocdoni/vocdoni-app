import { Button, HStack, Icon, Text } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { WhatsappIcon } from '~theme/icons'
import { useAppEnv } from '~src/app-env'

interface WhatsAppButtonProps {
  noExpand?: boolean
}

export function WhatsAppButton({ noExpand }: WhatsAppButtonProps) {
  const { t } = useTranslation()
  const phoneNumber = (useAppEnv().WHATSAPP_PHONE_NUMBER ?? '').replace(/\D/g, '')
  const whatsappUrl = `https://wa.me/${phoneNumber}`

  return (
    <Button asChild variant='whatsapp'>
      <a
        href={whatsappUrl}
        target='_blank'
        rel='noopener noreferrer'
        aria-label={noExpand ? t('whatsapp_contact', 'Talk with us!') : undefined}
      >
        <HStack gap='2'>
          <Icon as={WhatsappIcon} boxSize='icon.lg' flexShrink={0} />
          {!noExpand && <Text as='span'>{t('whatsapp_contact', 'Talk with us!')}</Text>}
        </HStack>
      </a>
    </Button>
  )
}
