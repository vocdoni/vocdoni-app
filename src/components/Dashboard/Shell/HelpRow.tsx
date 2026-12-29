import { Box, Button, type ButtonProps, Icon, Popover, Portal, Text } from '@chakra-ui/react'
import { forwardRef, useId, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { ChatPanel, type ChatFocusTarget } from '~components/SupportChat/ChatPanel'
import { Tooltip } from '~components/ui/Tooltip'
import { useIsDesktop } from '~components/ui/useIsMobile'
import { ChatIcon } from '~theme/icons'
import { useHelp } from './HelpProvider'
import { HelpNudge } from './HelpNudge'
import { useShell } from './ShellProvider'

// The board's gap from the row's end, and how far the panel's foot drops below the row's.
const PANEL_OFFSET = { mainAxis: 14, crossAxis: 12 }

type HelpRowProps = ButtonProps & { collapsed?: boolean; dot?: boolean }

const HelpButton = forwardRef<HTMLButtonElement, HelpRowProps>(({ collapsed, dot, ...props }, ref) => {
  const { t } = useTranslation()
  const label = t('menu.help', { defaultValue: 'Help' })

  return (
    <Button
      ref={ref}
      variant='nav-item'
      colorPalette='gray'
      data-collapsed={collapsed ? '' : undefined}
      aria-label={dot ? t('help.row_nudge', { defaultValue: 'Help. Need help?' }) : collapsed ? label : undefined}
      {...props}
    >
      <Icon as={ChatIcon} />
      {!collapsed && (
        <Text as='span' truncate>
          {label}
        </Text>
      )}
      {dot && <Box as='span' data-dot='' aria-hidden />}
    </Button>
  )
})
HelpButton.displayName = 'HelpButton'

/** The sidebar's "Help" row: the panel opens beside it, and so does the nudge's bubble. */
export const SidebarHelp = () => {
  const { t } = useTranslation()
  const { collapsed } = useShell()
  const help = useHelp()
  const isDesktop = useIsDesktop({ ssr: false })
  const rowRef = useRef<HTMLButtonElement>(null)
  const rowId = useId()
  const focusRef = useRef<ChatFocusTarget>(null)

  if (!help) return null
  const { open, setOpen, dot, bubble, chat, dismissNudge } = help

  return (
    <>
      <Popover.Root
        variant='compose'
        open={open && isDesktop}
        onOpenChange={(details) => setOpen(details.open)}
        positioning={{ placement: 'right-end', offset: PANEL_OFFSET, flip: false }}
        ids={{ trigger: rowId }}
        initialFocusEl={() => focusRef.current}
        // The call booking opens over the panel: the press that closes it arrives once it is gone, as one outside.
        onInteractOutside={(event) => {
          const { target } = event.detail.originalEvent
          if (target instanceof Element && target.closest('[data-scope="dialog"]')) event.preventDefault()
        }}
        lazyMount
        unmountOnExit
      >
        <Tooltip
          content={t('menu.help', { defaultValue: 'Help' })}
          disabled={!collapsed}
          open={open || bubble ? false : undefined}
          positioning={{ placement: 'right' }}
          ids={{ trigger: rowId }}
        >
          {/* The shared id makes one button the trigger of both the tooltip and the panel */}
          <Popover.Trigger asChild>
            <HelpButton ref={rowRef} collapsed={collapsed} dot={dot} />
          </Popover.Trigger>
        </Tooltip>
        <Portal>
          <Popover.Positioner>
            <Popover.Content aria-label={t('help.title', { defaultValue: 'Vocdoni help' })}>
              <ChatPanel chat={chat} focusRef={focusRef} onClose={() => setOpen(false)} />
            </Popover.Content>
          </Popover.Positioner>
        </Portal>
      </Popover.Root>
      {bubble && <HelpNudge rowRef={rowRef} onOpen={() => setOpen(true)} onDismiss={dismissNudge} />}
    </>
  )
}

/** The drawer's "Help" row: it closes the drawer, and the frame's dialog takes over. */
export const DrawerHelp = () => {
  const help = useHelp()
  const { closeDrawer } = useShell()

  if (!help) return null

  return (
    <HelpButton
      aria-haspopup='dialog'
      aria-expanded={help.open}
      onClick={() => {
        closeDrawer()
        help.setOpen(true)
      }}
    />
  )
}
