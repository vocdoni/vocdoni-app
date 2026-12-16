import { Button, Flex, Icon } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { Link as RouterLink } from 'react-router'
import { Routes } from '~routes'
import { AddIcon, UploadIcon } from '~theme/icons'
import { MemberManager } from './Manager'

export const MembersHeaderActions = () => {
  const { t } = useTranslation()

  return (
    <Flex gap='2' flexWrap='wrap'>
      <Button asChild variant='outline' size='sm'>
        {/* data-testid: the e2e flow opens the import wizard through this link */}
        <RouterLink to={Routes.dashboard.memberbase.import} data-testid='members-import-open'>
          <Icon as={UploadIcon} />
          {t('members.import.open', { defaultValue: 'Import members' })}
        </RouterLink>
      </Button>
      <MemberManager
        restoreDraft
        control={
          <Button size='sm' variant='outline'>
            <Icon as={AddIcon} />
            {t('memberbase.add_member.button', { defaultValue: 'Add Member' })}
          </Button>
        }
      />
    </Flex>
  )
}
