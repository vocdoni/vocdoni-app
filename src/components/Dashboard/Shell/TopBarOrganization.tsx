import { Button, Icon, Text } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { ChevronsUpDownIcon } from '~theme/icons'
import { TOP_BAR_ORGANIZATION_GAP } from './floating'
import { OrganizationSwitcher } from './OrganizationSwitcher'
import { OrganizationTile, TilePlaceholder, useOrganizationIdentity, WordPlaceholder } from './OrganizationTile'
import { TriggerAction } from './TriggerAction'

/** The top bar's organization switcher: as wide as its name, which truncates. */
export const TopBarOrganization = () => {
  const { t } = useTranslation()
  const { name, logo, isLoading } = useOrganizationIdentity()

  return (
    <OrganizationSwitcher
      gutter={TOP_BAR_ORGANIZATION_GAP}
      trigger={
        <Button variant='identity' aria-haspopup='menu' disabled={isLoading}>
          <TriggerAction>{t('organization_menu.switch', { defaultValue: 'Switch organization' })}</TriggerAction>
          {isLoading && (
            <>
              <TilePlaceholder />
              <Text as='span' textStyle='identity-name'>
                <WordPlaceholder w='32' />
              </Text>
            </>
          )}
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
