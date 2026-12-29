import { Button, type ButtonProps, Icon, Text } from '@chakra-ui/react'
import { Link as RouterLink } from 'react-router'
import { Tooltip } from '~components/ui/Tooltip'
import { usePrefetchRoute } from '~src/router/route-prefetch'
import type { ShellNavigation } from './navigation'
import { useShell } from './ShellProvider'

type NewVoteButtonProps = ButtonProps & { action: NonNullable<ShellNavigation['action']> }

/** The navigation's main action, in the sidebar and in the drawer. */
export const NewVoteButton = ({ action, ...props }: NewVoteButtonProps) => {
  const { collapsed } = useShell()
  const prefetch = usePrefetchRoute()

  return (
    <Tooltip content={action.label} disabled={!collapsed} positioning={{ placement: 'right' }}>
      {/* It keeps its height when the rows around it are short of room and scroll. */}
      <Button asChild size='nav' flexShrink={0} data-collapsed={collapsed ? '' : undefined} {...props}>
        <RouterLink
          to={action.to}
          aria-label={collapsed ? action.label : undefined}
          onMouseEnter={() => prefetch(action.to)}
          onFocus={() => prefetch(action.to)}
        >
          <Icon as={action.icon} />
          {!collapsed && <Text as='span'>{action.label}</Text>}
        </RouterLink>
      </Button>
    </Tooltip>
  )
}
