import { Drawer, Flex, Icon, Stack } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { CloseButton } from '~components/ui/CloseButton'
import { CloseIcon } from '~theme/icons'
import { BrandLink } from './BrandLink'
import { DrawerHelp } from './HelpRow'
import { NavList } from './NavList'
import { type ShellNavigation, useFootReady } from './navigation'
import { NewVoteButton } from './NewVoteButton'
import { useShell } from './ShellProvider'

/** The navigation below `lg`, opened from the top bar. It has no visible title, so a label names the dialog. */
export const NavDrawer = ({ navigation }: { navigation: ShellNavigation }) => {
  const { t } = useTranslation()
  const { drawerOpen, closeDrawer } = useShell()
  const footReady = useFootReady()

  return (
    <Drawer.Root
      aria-label={t('menu.title', { defaultValue: 'Menu' })}
      variant='sidebar'
      placement='start'
      open={drawerOpen}
      onOpenChange={({ open }) => (!open ? closeDrawer() : undefined)}
    >
      <Drawer.Backdrop />
      <Drawer.Positioner>
        {/* Any link closes it: one to the current page changes no path, so the provider would not. */}
        <Drawer.Content
          onClick={({ target }) => {
            if (target instanceof Element && target.closest('a')) closeDrawer()
          }}
        >
          <Flex align='center' justify='space-between' h='11' ps='2.5' flexShrink={0}>
            <BrandLink home={navigation.home} />
            <CloseButton
              size='sm'
              colorPalette='gray'
              me='-1'
              aria-label={t('menu.close', { defaultValue: 'Close the menu' })}
              onClick={closeDrawer}
            >
              <Icon as={CloseIcon} boxSize='icon.md' />
            </CloseButton>
          </Flex>
          {/* The margin and padding keep the rows' focus rings from being clipped by the scroll. */}
          <Stack
            as='nav'
            aria-label={t('menu.main', { defaultValue: 'Main navigation' })}
            flex='1'
            minH='0'
            overflowY='auto'
            gap='0'
            mx='-1'
            px='1'
          >
            {navigation.action && <NewVoteButton action={navigation.action} mt='2' mb='3' />}
            <NavList entries={navigation.main} flexShrink={0} />
            {footReady && (
              <NavList entries={navigation.foot} mt='auto' flexShrink={0}>
                <DrawerHelp />
              </NavList>
            )}
          </Stack>
        </Drawer.Content>
      </Drawer.Positioner>
    </Drawer.Root>
  )
}
