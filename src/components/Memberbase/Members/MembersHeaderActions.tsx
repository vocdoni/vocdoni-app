import { Button, Icon } from '@chakra-ui/react'
import { type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { ResponsiveMenu } from '~components/ui/ResponsiveMenu'
import { Routes } from '~routes'
import { AddIcon, AddUserIcon, ChevronDownIcon, UploadIcon, UsersIcon } from '~theme/icons'

type AddMembersMenuProps = {
  /** `sm` in a toolbar; the default size in an empty state */
  size?: 'sm'
  onAddOne: () => void
  /** Set in a census: the menu adds from all members, and a new member joins the census */
  onPickFromAll?: () => void
  triggerRef?: Ref<HTMLButtonElement>
}

/** The one way into adding members: the file import and the new row, or in a census the picker and the row. */
export const AddMembersMenu = ({ size, onAddOne, onPickFromAll, triggerRef }: AddMembersMenuProps) => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const label = t('members.add.open', { defaultValue: 'Add members' })
  const addOne = {
    value: 'one',
    icon: AddUserIcon,
    label: t('members.add.one', { defaultValue: 'Add one member by hand' }),
    description: t('members.add.one_hint', { defaultValue: 'A single one, typing their details' }),
    onSelect: onAddOne,
  }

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
      items={
        onPickFromAll
          ? [
              {
                value: 'pick',
                icon: UsersIcon,
                label: t('members.census.pick_from_all', { defaultValue: 'Pick from all members' }),
                description: t('members.census.pick_from_all_hint', { defaultValue: 'Members you already have' }),
                onSelect: onPickFromAll,
              },
              {
                ...addOne,
                label: t('members.census.add_new', { defaultValue: 'Add a new member' }),
                description: t('members.census.add_new_hint', {
                  defaultValue: 'Type their details and they join this census.',
                }),
              },
            ]
          : [
              {
                value: 'import',
                icon: UploadIcon,
                label: t('members.add.import', { defaultValue: 'Import a file' }),
                description: t('members.add.import_hint', { defaultValue: 'Excel or CSV, many members at once' }),
                // testId: the e2e import flow enters the wizard through this item
                testId: 'members-import-open',
                onSelect: () => navigate(Routes.dashboard.memberbase.import),
              },
              addOne,
            ]
      }
    />
  )
}
