import { Button, Icon } from '@chakra-ui/react'
import { type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { ResponsiveMenu } from '~components/ui/ResponsiveMenu'
import { Routes } from '~routes'
import { AddIcon, AddUserIcon, ChevronDownIcon, UploadIcon } from '~theme/icons'

type AddMembersMenuProps = {
  /** `sm` in a toolbar; the default size in an empty state */
  size?: 'sm'
  onAddOne: () => void
  triggerRef?: Ref<HTMLButtonElement>
}

/** The one way into adding members: a menu with the file import and the new member row. */
export const AddMembersMenu = ({ size, onAddOne, triggerRef }: AddMembersMenuProps) => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const label = t('members.add.open', { defaultValue: 'Add members' })

  return (
    <ResponsiveMenu
      label={label}
      trigger={
        // data-testid: the e2e import flow opens this menu to reach the import item
        <Button ref={triggerRef} size={size} variant='outline' data-testid='members-add-open'>
          <Icon as={AddIcon} />
          {label}
          <Icon as={ChevronDownIcon} />
        </Button>
      }
      items={[
        {
          value: 'import',
          icon: UploadIcon,
          label: t('members.add.import', { defaultValue: 'Import a file' }),
          description: t('members.add.import_hint', { defaultValue: 'Excel or CSV, many members at once' }),
          // testId: the e2e import flow enters the wizard through this item
          testId: 'members-import-open',
          onSelect: () => navigate(Routes.dashboard.memberbase.import),
        },
        {
          value: 'one',
          icon: AddUserIcon,
          label: t('members.add.one', { defaultValue: 'Add one member by hand' }),
          description: t('members.add.one_hint', { defaultValue: 'A single one, typing their details' }),
          // After the menu closes: its focus return to the trigger would otherwise take the row's first field
          onSelect: () => requestAnimationFrame(onAddOne),
        },
      ]}
    />
  )
}
