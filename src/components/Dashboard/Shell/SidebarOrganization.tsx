import { Button, Icon, Stack, Text, VisuallyHidden } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { useMembersCount } from '~src/queries/members'
import { ChevronsUpDownIcon } from '~theme/icons'
import { OrganizationSwitcher } from './OrganizationSwitcher'
import { OrganizationTile, useOrganizationIdentity } from './OrganizationTile'
import { useShell } from './ShellProvider'
import { useMembersNote } from './useMembersNote'

/** The sidebar's organization switcher: 44px high, only its tile and 32px once collapsed. */
export const SidebarOrganization = () => {
  const { t } = useTranslation()
  const { collapsed } = useShell()
  const { name, logo } = useOrganizationIdentity()

  return (
    <OrganizationSwitcher
      gutter={6}
      tooltip={collapsed ? name : undefined}
      trigger={
        <Button
          variant='identity'
          colorPalette='gray'
          data-collapsed={collapsed ? '' : undefined}
          aria-label={t('organization_menu.switch', { defaultValue: 'Switch organization' })}
        >
          {name && <OrganizationTile name={name} logo={logo} />}
          {collapsed ? (
            <VisuallyHidden>{name}</VisuallyHidden>
          ) : (
            <>
              <Stack as='span' gap='0' flex='1' minW='0'>
                <Text as='span' textStyle='identity-name' truncate>
                  {name}
                </Text>
                <MembersLine />
              </Stack>
              <Icon as={ChevronsUpDownIcon} />
            </>
          )}
        </Button>
      }
    />
  )
}

// The number is set in figures, the words around it are not
const MembersLine = () => {
  const { total } = useMembersCount()
  const note = useMembersNote()(total)
  if (!note) return null
  const [, before, figure, after] = note.match(/^(\D*)(\d(?:.*\d)?)?(.*)$/) ?? ['', note]

  return (
    <Text as='span' textStyle='identity-note' color='fg.subtle' truncate>
      {before}
      {figure && (
        <Text as='span' textStyle='figure'>
          {figure}
        </Text>
      )}
      {after}
    </Text>
  )
}
