import { Flex, Icon, Text } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { Tooltip } from '~components/ui/Tooltip'
import { WarningIcon } from '~theme/icons'

// The address sits in a tooltip, so the row flags the problem without repeating the member's data.
export const IncompleteEmail = ({ email }: { email: string }) => {
  const { t } = useTranslation()

  return (
    <Tooltip content={email} contentProps={{ className: 'ph-no-capture' }}>
      <Flex as='span' align='center' gap='1' color='fg.warning' tabIndex={0} className='ph-no-capture'>
        <Icon as={WarningIcon} boxSize='icon.sm' aria-hidden />
        <Text textStyle='body-sm'>{t('members.table.incomplete_email', { defaultValue: 'Incomplete email' })}</Text>
      </Flex>
    </Tooltip>
  )
}
