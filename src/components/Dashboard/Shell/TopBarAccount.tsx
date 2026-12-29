import { Avatar, Button, VisuallyHidden } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { AccountMenu } from './AccountMenu'
import { TOP_BAR_ACCOUNT_GAP } from './floating'
import { TriggerAction } from './TriggerAction'
import { usePerson } from './usePerson'

/** The top bar's account button: the avatar alone, its menu under it at the bar's end. */
export const TopBarAccount = () => {
  const { t } = useTranslation()
  const person = usePerson()

  const button = (
    <Button variant='person' aria-haspopup='menu' disabled={!person}>
      <TriggerAction>
        {t('account_menu.button', { defaultValue: 'Account: profile, language, appearance and sign out' })}
      </TriggerAction>
      <Avatar.Root variant='person' aria-hidden>
        {person && <Avatar.Fallback name={person.name} />}
      </Avatar.Root>
      {person && <VisuallyHidden>{person.name}</VisuallyHidden>}
    </Button>
  )
  if (!person) return button

  return (
    <AccountMenu id='topbar' person={person} placement='bottom-end' gutter={TOP_BAR_ACCOUNT_GAP} trigger={button} />
  )
}
