import { Button, Icon, Text } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { ChevronsUpDownIcon } from '~theme/icons'
import { OrganizationSwitcher } from './OrganizationSwitcher'
import { OrganizationTile, useOrganizationIdentity } from './OrganizationTile'
import { TriggerAction } from './TriggerAction'

/** The top bar's organization switcher: as wide as its name, which truncates. */
export const TopBarOrganization = () => {
  const { t } = useTranslation()
  const { name, logo } = useOrganizationIdentity()

  return (
    <OrganizationSwitcher
      gutter={4}
      trigger={
        <Button variant='identity' colorPalette='gray' aria-haspopup='menu'>
          <TriggerAction>{t('organization_menu.switch', { defaultValue: 'Switch organization' })}</TriggerAction>
          {name && (
            <>
              <OrganizationTile name={name} logo={logo} />
              <Text as='span' textStyle='identity-name' truncate>
                {name}
              </Text>
              <Icon as={ChevronsUpDownIcon} />
            </>
          )}
        </Button>
      }
    />
  )
}
