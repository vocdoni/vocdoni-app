import { Flex, Icon, IconButton } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import { SidebarIcon } from '~theme/icons'
import { BrandLink } from './BrandLink'
import type { ShellNavigation } from './navigation'
import { useShell } from './ShellProvider'

/** The sidebar's logo and the button that collapses it. */
export const BrandRow = ({ home }: { home: ShellNavigation['home'] }) => {
  const { t } = useTranslation()
  const { collapsed, toggleCollapsed } = useShell()

  return (
    <Flex
      direction={collapsed ? 'column' : 'row'}
      align='center'
      justify='space-between'
      gap='2.5'
      ps={collapsed ? '0' : '2'}
      pe={collapsed ? '0' : '0.5'}
    >
      <BrandLink home={home} minimal={collapsed} />
      <IconButton
        aria-label={
          collapsed
            ? t('menu.show', { defaultValue: 'Show the menu' })
            : t('menu.hide', { defaultValue: 'Hide the menu' })
        }
        aria-expanded={!collapsed}
        colorPalette='gray'
        variant='collapse'
        size='xs'
        onClick={toggleCollapsed}
      >
        <Icon as={SidebarIcon} boxSize='icon.sm' color='fg.subtle' />
      </IconButton>
    </Flex>
  )
}
