import { Avatar, Button } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { AccountMenu } from './AccountMenu'
import { usePerson } from './usePerson'

/** The top bar's account button: the avatar alone, its menu under it at the bar's end. */
export const TopBarAccount = () => {
  const { t } = useTranslation()
  const person = usePerson()
  if (!person) return null

  return (
    <AccountMenu
      id='topbar'
      person={person}
      placement='bottom-end'
      // 50px from the top of the screen, as the board places it
      gutter={2.5}
      trigger={
        <Button
          variant='account'
          colorPalette='gray'
          aria-haspopup='menu'
          aria-label={t('account_menu.button', {
            defaultValue: 'Account: profile, language, appearance and sign out',
          })}
        >
          <Avatar.Root variant='person' aria-hidden>
            <Avatar.Fallback name={person.name} />
          </Avatar.Root>
        </Button>
      }
    />
  )
}
