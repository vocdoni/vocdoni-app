import { Button, Icon, Stack, Text, VisuallyHidden } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { useMembersCount } from '~src/queries/members'
import { ChevronsUpDownIcon } from '~theme/icons'
import { SIDEBAR_MENU_GAP } from './floating'
import { MembersNote } from './MembersNote'
import { OrganizationSwitcher } from './OrganizationSwitcher'
import { OrganizationTile, TilePlaceholder, useOrganizationIdentity, WordPlaceholder } from './OrganizationTile'
import { useShell } from './ShellProvider'
import { TriggerAction } from './TriggerAction'
import { useCurrentMembership } from './useOrganizations'

/** The sidebar's organization switcher: 44px high, only its tile and 32px once collapsed. */
export const SidebarOrganization = () => {
  const { t } = useTranslation()
  const { collapsed } = useShell()
  const { name, logo, isLoading } = useOrganizationIdentity()
  const membership = useCurrentMembership()

  return (
    <OrganizationSwitcher
      gutter={SIDEBAR_MENU_GAP}
      tooltip={collapsed ? name : undefined}
      trigger={
        <Button variant='identity' disabled={isLoading} data-collapsed={collapsed ? '' : undefined}>
          <TriggerAction>{t('organization_menu.switch', { defaultValue: 'Switch organization' })}</TriggerAction>
          {isLoading && <TilePlaceholder />}
          {name && <OrganizationTile name={name} logo={logo} />}
          {collapsed ? (
            <VisuallyHidden>{name}</VisuallyHidden>
          ) : (
            <>
              <Stack as='span' gap='0' flex='1' minW='0'>
                <Text as='span' textStyle='identity-name' truncate>
                  {isLoading ? <WordPlaceholder w='32' /> : name}
                </Text>
                {!membership?.isIntegrator && <MembersLine />}
              </Stack>
              <Icon as={ChevronsUpDownIcon} />
            </>
          )}
        </Button>
      }
    />
  )
}

const MembersLine = () => {
  const { total, isError } = useMembersCount()
  if (total === undefined && isError) return null

  return (
    <Text as='span' textStyle='identity-note' color='fg.subtle' truncate>
      {total === undefined ? (
        <WordPlaceholder w='20' />
      ) : (
        <MembersNote count={total} figure={<Text as='span' textStyle='figure' />} />
      )}
    </Text>
  )
}
