import { chakra, Icon, IconButton, Spacer } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import UserProfile from '~components/Dashboard/Menu/UserProfile'
import { ChromeBar as chromeBarRecipe } from '~theme/recipes/chrome'
import { MenuIcon } from '~theme/icons'
import { useShell } from './ShellProvider'
import { TopBarOrganization } from './TopBarOrganization'

const Bar = chakra('header', chromeBarRecipe)

/**
 * The top bar below `lg`: the drawer's button, the organization and the account. Hidden from `lg` by CSS, so the first
 * paint is right at every width.
 */
export const TopBar = () => {
  const { t } = useTranslation()
  const { drawerOpen, openDrawer } = useShell()

  return (
    <Bar display={{ base: 'flex', lg: 'none' }} alignItems='center' h='dashboard.topbar' flexShrink={0} ps='1' pe='1.5'>
      <IconButton
        aria-label={t('menu.open', { defaultValue: 'Open the menu' })}
        aria-haspopup='dialog'
        aria-expanded={drawerOpen}
        colorPalette='gray'
        variant='ghost'
        size='xs'
        onClick={openDrawer}
      >
        <Icon as={MenuIcon} boxSize='icon.md' color='fg.muted' />
      </IconButton>
      <TopBarOrganization />
      <Spacer minW='2' />
      {/* The account menu mounts here. */}
      <UserProfile compact />
    </Bar>
  )
}
