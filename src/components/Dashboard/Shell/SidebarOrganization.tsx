import { OrganizationIdentity } from './OrganizationIdentity'
import { useShell } from './ShellProvider'

/** Where the sidebar's organization switcher goes: 44px high, 32px collapsed. */
export const SidebarOrganization = () => {
  const { collapsed } = useShell()

  return (
    <OrganizationIdentity
      collapsed={collapsed}
      h={collapsed ? '8' : '11'}
      px={collapsed ? '0' : '2'}
      justifyContent={collapsed ? 'center' : 'flex-start'}
    />
  )
}
