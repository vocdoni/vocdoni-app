import { Button, Icon, Stack, type StackProps, Text } from '@chakra-ui/react'
import { Link as RouterLink, useLocation } from 'react-router'
import { Tooltip } from '~components/ui/Tooltip'
import { usePrefetchRoute } from '~src/router/route-prefetch'
import { quantity } from '~utils/numbers'
import { isCurrent, type NavEntry } from './navigation'

type NavListProps = StackProps & {
  entries: NavEntry[]
  /** The collapsed sidebar: icons alone, with the labels in tooltips. */
  collapsed?: boolean
}

/** A list of navigation rows; `children` follow the entries in the same column. */
export const NavList = ({ entries, collapsed, children, ...props }: NavListProps) => (
  <Stack gap={{ base: '0.5', lg: 'seam' }} {...props}>
    {entries.map((entry) => (
      <NavLink key={entry.id} entry={entry} collapsed={collapsed} />
    ))}
    {children}
  </Stack>
)

const NavLink = ({ entry, collapsed }: { entry: NavEntry; collapsed?: boolean }) => {
  const { pathname } = useLocation()
  const prefetch = usePrefetchRoute()

  return (
    <Tooltip content={entry.label} disabled={!collapsed} positioning={{ placement: 'right' }}>
      <Button asChild variant='nav-item' colorPalette='gray' data-collapsed={collapsed ? '' : undefined}>
        <RouterLink
          to={entry.to}
          aria-current={isCurrent(entry, pathname) ? 'page' : undefined}
          aria-label={collapsed ? entry.label : undefined}
          // Starts the section's code on intent, so the click rarely waits for it
          onMouseEnter={() => prefetch(entry.to)}
          onFocus={() => prefetch(entry.to)}
        >
          <Icon as={entry.icon} />
          {!collapsed && (
            <>
              <Text as='span' truncate>
                {entry.label}
              </Text>
              {!!entry.count && (
                <Text as='span' textStyle='count' color='fg.subtle' ms='auto'>
                  {quantity(entry.count)}
                </Text>
              )}
            </>
          )}
        </RouterLink>
      </Button>
    </Tooltip>
  )
}
