import { Button, Flex, Icon } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { AddIcon } from '~theme/icons'
import { ImportMembers } from './Import'
import { MemberManager } from './Manager'

export const MembersHeaderActions = () => {
  const { t } = useTranslation()

  return (
    <Flex gap='2'>
      <ImportMembers />
      <MemberManager
        restoreDraft
        control={
          <Button>
            <Icon as={AddIcon} />
            {t('memberbase.add_member.button', { defaultValue: 'Add Member' })}
          </Button>
        }
      />
    </Flex>
  )
}
