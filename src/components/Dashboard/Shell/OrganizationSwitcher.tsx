import { Avatar, Icon, Stack, Tag, Text } from '@chakra-ui/react'
import type { ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import { Link as RouterLink } from 'react-router'
import { SheetMenu } from '~components/ui/SheetMenu'
import { Routes } from '~routes'
import { useMembersCount, useMembersCounts } from '~src/queries/members'
import { AddIcon } from '~theme/icons'
import { MembersNote } from './MembersNote'
import { OrganizationTile } from './OrganizationTile'
import { type ListedOrganization, useCurrentMembership, useOrganizations } from './useOrganizations'
import { useSelectOrganization } from './useSelectOrganization'

type OrganizationSwitcherProps = {
  trigger: ReactElement
  gutter: number
  tooltip?: string
}

/** The button that names the organization, and the menu (a sheet on a phone) that switches to another. */
export const OrganizationSwitcher = (props: OrganizationSwitcherProps) => {
  const { t } = useTranslation()
  const current = useCurrentMembership()

  return (
    <SheetMenu.Root
      label={t('organization_menu.title', { defaultValue: 'Your organizations' })}
      variant='identity'
      initialFocus={current?.organization.address}
      {...props}
    >
      <OrganizationList />
    </SheetMenu.Root>
  )
}

// Mounted only while the menu is open, so other organizations' names and totals are not read before that
const OrganizationList = () => {
  const { t } = useTranslation()
  const { organizations, current, canCreate } = useOrganizations()
  const selectOrganization = useSelectOrganization()
  const { total } = useMembersCount()
  // An integrator's own organization has no members to count: they are in the ones it manages
  const totals = useMembersCounts(organizations.filter((o) => !o.isCurrent && !o.isIntegrator).map((o) => o.address))
  const countOf = ({ address, isCurrent, isIntegrator }: ListedOrganization) => {
    if (isIntegrator) return
    return isCurrent ? total : totals[address]
  }

  const select = (address: string) => {
    const chosen = organizations.find((o) => o.address === address)
    if (chosen) selectOrganization(chosen.organization, chosen.isIntegrator)
  }

  return (
    <>
      <SheetMenu.Head title={t('organization_menu.title', { defaultValue: 'Your organizations' })} />
      <SheetMenu.RadioGroup value={current?.address ?? ''} onValueChange={select}>
        {organizations.map((organization) => (
          <SheetMenu.RadioItem key={organization.address} value={organization.address}>
            <OrganizationRow organization={organization} count={countOf(organization)} />
          </SheetMenu.RadioItem>
        ))}
      </SheetMenu.RadioGroup>
      {canCreate && (
        <>
          <SheetMenu.Separator />
          <SheetMenu.Group>
            <SheetMenu.Item value='create-organization' asChild>
              <RouterLink to={Routes.dashboard.organizationCreate}>
                <Avatar.Root variant='tile-action' aria-hidden>
                  <Avatar.Fallback>
                    <Icon as={AddIcon} />
                  </Avatar.Fallback>
                </Avatar.Root>
                <Text as='span' textStyle='identity-title' truncate>
                  {t('organization_menu.create', { defaultValue: 'Create a new organization' })}
                </Text>
              </RouterLink>
            </SheetMenu.Item>
          </SheetMenu.Group>
        </>
      )}
      <SheetMenu.Close />
    </>
  )
}

const OrganizationRow = ({ organization, count }: { organization: ListedOrganization; count?: number }) => {
  return (
    <>
      <OrganizationTile variant='tile-list' name={organization.name} logo={organization.logo} />
      <Stack as='span' gap='0' flex='1' minW='0'>
        <Text as='span' data-part='title' textStyle='identity-title' truncate>
          {organization.name}
        </Text>
        {count !== undefined && (
          <Text as='span' textStyle='identity-note' color='fg.subtle'>
            <MembersNote count={count} />
          </Text>
        )}
      </Stack>
      {organization.isIntegrator && (
        <Tag.Root>
          {/* "API" is a universal acronym, not translated in any locale */}
          <Tag.Label>API</Tag.Label>
        </Tag.Root>
      )}
    </>
  )
}
