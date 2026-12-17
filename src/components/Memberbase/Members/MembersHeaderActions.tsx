import { Button, Flex, Icon } from '@chakra-ui/react'
import { type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { Link as RouterLink } from 'react-router'
import { Routes } from '~routes'
import { AddIcon, UploadIcon } from '~theme/icons'

type MembersHeaderActionsProps = {
  onAddOne: () => void
  triggerRef: Ref<HTMLButtonElement>
}

export const MembersHeaderActions = ({ onAddOne, triggerRef }: MembersHeaderActionsProps) => {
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
      <Button ref={triggerRef} size='sm' variant='outline' onClick={onAddOne}>
        <Icon as={AddIcon} />
        {t('memberbase.add_member.button', { defaultValue: 'Add Member' })}
      </Button>
    </Flex>
  )
}
