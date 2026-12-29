import { Avatar, Button, Text, VisuallyHidden } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { AccountMenu } from './AccountMenu'
import { SIDEBAR_MENU_GAP } from './floating'
import { useShell } from './ShellProvider'
import { TriggerAction } from './TriggerAction'
import { shortLanguageName, useLanguageChoices } from './useLanguageChoices'
import { usePerson } from './usePerson'

/** The account row at the sidebar's foot: the avatar, the name and the language; the avatar alone once collapsed. */
export const SidebarAccount = () => {
  const { t } = useTranslation()
  const { collapsed } = useShell()
  const { current } = useLanguageChoices()
  const person = usePerson()

  const button = (
    <Button variant='person' mt='seam' disabled={!person} data-collapsed={collapsed ? '' : undefined}>
      <TriggerAction>
        {t('account_menu.button', { defaultValue: 'Account: profile, language, appearance and sign out' })}
      </TriggerAction>
      <Avatar.Root variant='person' aria-hidden>
        {person && <Avatar.Fallback name={person.name} />}
      </Avatar.Root>
      {person && collapsed && <VisuallyHidden>{person.name}</VisuallyHidden>}
      {person && !collapsed && (
        <>
          <Text as='span' data-part='name' textStyle='control' truncate>
            {person.name}
          </Text>
          {current && (
            <Text as='span' data-part='note' textStyle='caption' lang={current.code} whiteSpace='nowrap'>
              {shortLanguageName(current)}
            </Text>
          )}
        </>
      )}
    </Button>
  )
  // The empty row keeps its place until the profile arrives: the list over it is anchored to the bottom
  if (!person) return button

  return (
    <AccountMenu
      id='sidebar'
      person={person}
      placement='top-start'
      gutter={SIDEBAR_MENU_GAP}
      tooltip={collapsed ? person.name : undefined}
      trigger={button}
    />
  )
}
