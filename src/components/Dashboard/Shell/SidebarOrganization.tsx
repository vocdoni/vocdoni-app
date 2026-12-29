import { Button, Icon, Stack, Text, VisuallyHidden } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { useMembersCount } from '~src/queries/members'
import { ChevronsUpDownIcon } from '~theme/icons'
import { MembersNote } from './MembersNote'
import { OrganizationSwitcher } from './OrganizationSwitcher'
import { OrganizationTile, useOrganizationIdentity } from './OrganizationTile'
import { useShell } from './ShellProvider'
import { TriggerAction } from './TriggerAction'
import { useCurrentMembership } from './useOrganizations'

/** The sidebar's organization switcher: 44px high, only its tile and 32px once collapsed. */
export const SidebarOrganization = () => {
  const { t } = useTranslation()
  const { collapsed } = useShell()
  const { name, logo } = useOrganizationIdentity()
  const membership = useCurrentMembership()

  return (
    <OrganizationSwitcher
      gutter={6}
      tooltip={collapsed ? name : undefined}
      trigger={
        <Button variant='identity' colorPalette='gray' data-collapsed={collapsed ? '' : undefined}>
          <TriggerAction>{t('organization_menu.switch', { defaultValue: 'Switch organization' })}</TriggerAction>
          {name && <OrganizationTile name={name} logo={logo} />}
          {collapsed ? (
            <VisuallyHidden>{name}</VisuallyHidden>
          ) : (
            <>
              <Stack as='span' gap='0' flex='1' minW='0'>
                <Text as='span' textStyle='identity-name' truncate>
                  {name}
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
  const { total } = useMembersCount()
  if (total === undefined) return null

  return (
    <Text as='span' textStyle='identity-note' color='fg.subtle' truncate>
      <MembersNote count={total} figure={<Text as='span' textStyle='figure' />} />
    </Text>
  )
}
