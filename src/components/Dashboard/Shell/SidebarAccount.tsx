import { Avatar, Button, Text, VisuallyHidden } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { AccountMenu } from './AccountMenu'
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
  if (!person) return null

  return (
    <AccountMenu
      id='sidebar'
      person={person}
      placement='top-start'
      gutter={6}
      tooltip={collapsed ? person.name : undefined}
      trigger={
        <Button variant='account' colorPalette='gray' mt='seam' data-collapsed={collapsed ? '' : undefined}>
          <TriggerAction>
            {t('account_menu.button', { defaultValue: 'Account: profile, language, appearance and sign out' })}
          </TriggerAction>
          <Avatar.Root variant='person' aria-hidden>
            <Avatar.Fallback name={person.name} />
          </Avatar.Root>
          {collapsed ? (
            <VisuallyHidden>{person.name}</VisuallyHidden>
          ) : (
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
      }
    />
  )
}
