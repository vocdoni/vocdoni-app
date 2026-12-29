import { chakra, Stack } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { ChromeBar as chromeBarRecipe } from '~theme/recipes/chrome'
import { BrandRow } from './BrandRow'
import { SidebarHelp } from './HelpRow'
import { NavList } from './NavList'
import { type ShellNavigation, useFootReady } from './navigation'
import { NewVoteButton } from './NewVoteButton'
import { useShell } from './ShellProvider'
import { SidebarAccount } from './SidebarAccount'
import { SidebarOrganization } from './SidebarOrganization'

const Rail = chakra('nav', chromeBarRecipe)

/** The navigation from `lg`; CSS hides it below, so the first paint is right at every width. */
export const Sidebar = ({ navigation }: { navigation: ShellNavigation }) => {
  const { t } = useTranslation()
  const { collapsed, sidebarRef } = useShell()
  const footReady = useFootReady()

  return (
    <Rail
      ref={sidebarRef}
      edge='end'
      aria-label={t('menu.main', { defaultValue: 'Main navigation' })}
      display={{ base: 'none', lg: 'flex' }}
      flexDirection='column'
      gap='3'
      pt='3.5'
      px='3'
      pb='3'
      position='sticky'
      top='0'
      h='dvh'
      flexShrink={0}
      w={collapsed ? 'dashboard.menu.collapsed' : 'dashboard.menu.expanded'}
      zIndex='dashboard-menu'
      transition='[width {durations.slow} ease]'
    >
      <BrandRow home={navigation.home} />
      <SidebarOrganization />
      <Stack flex='1' minH='0' gap='2.5'>
        {/* The rows scroll on a short screen; the margin and padding keep their focus rings from being clipped. */}
        <Stack flex='1' minH='0' overflowY='auto' gap='3' m='-1' p='1'>
          {navigation.action && <NewVoteButton action={navigation.action} />}
          <NavList entries={navigation.main} collapsed={collapsed} flexShrink={0} />
          {footReady && (
            <NavList entries={navigation.foot} collapsed={collapsed} mt='auto' flexShrink={0}>
              <SidebarHelp />
            </NavList>
          )}
        </Stack>
        <SidebarAccount />
      </Stack>
    </Rail>
  )
}
