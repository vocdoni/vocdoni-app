import { Button, Drawer, IconButton, Menu, Portal, Stack, Text } from '@chakra-ui/react'
import { cloneElement, Fragment, useRef, useState, type ElementType, type ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import { useIsMobile } from '~components/ui/useIsMobile'
import { MoreIcon } from '~theme/icons'

export type ResponsiveMenuItem = {
  value: string
  label: string
  onSelect?: () => void
  href?: string
  /** With `href`: opens in a new tab, so the page the menu sits on (a live vote) stays open. */
  external?: boolean
  danger?: boolean
  disabled?: boolean
  /** A concept icon from ~theme/icons, drawn before the label. */
  icon?: ElementType
  /** A second line under the label, saying what the action is for. */
  description?: string
  /** The item's `data-testid`, for an e2e flow with no structural way to find it. Say why at the call site. */
  testId?: string
}

export type ResponsiveMenuProps = {
  /** The accessible name of the trigger and the title of the sheet. */
  label: string
  /** The sheet's title on a phone: the name of what the actions act on (a vote). Defaults to `label`. */
  title?: string
  /** Defaults to an icon button with the "more" icon, named by `label`. */
  trigger?: ReactElement
  items: ResponsiveMenuItem[]
  /** Called each time the menu or sheet opens, however it was opened (pointer or keyboard). */
  onOpen?: () => void
}

// Destructive items last, the rest in the order given.
const ordered = (items: ResponsiveMenuItem[]) => [...items.filter((i) => !i.danger), ...items.filter((i) => i.danger)]

// A disabled item is never a link: an anchor would still follow its href.
const linkOf = (item: ResponsiveMenuItem) => (item.href && !item.disabled ? item.href : undefined)
const linkProps = (item: ResponsiveMenuItem) =>
  item.external ? { href: item.href, target: '_blank', rel: 'noopener noreferrer' } : { href: item.href }

const ItemContent = ({ item }: { item: ResponsiveMenuItem }) => {
  const ItemIcon = item.icon
  return (
    <>
      {ItemIcon && <ItemIcon aria-hidden />}
      {item.description ? (
        <Stack gap='0' minW='0'>
          <span>{item.label}</span>
          <Text as='span' textStyle='item-description' color='fg.subtle'>
            {item.description}
          </Text>
        </Stack>
      ) : (
        item.label
      )}
    </>
  )
}

/**
 * A list of actions: a dropdown from `md` (menu `actions`: as wide as its items, each with its icon, a
 * rule before the destructive items), a bottom sheet of 52px rows below it (a menu is hard to hit with a thumb).
 * Destructive items come last, in the danger colour; with `href` an item is a link.
 */
export const ResponsiveMenu = ({ label, title, trigger, items, onOpen }: ResponsiveMenuProps) => {
  const { t } = useTranslation()
  // Behaviour, not look: a phone gets a bottom sheet, wider screens a dropdown. Every user is on the client-only
  // dashboard, so the first render reads the screen.
  const isMobile = useIsMobile({ ssr: false })
  const [open, setOpen] = useState(false)
  // The menu and the sheet give focus back to the trigger when they close, so a chosen item's action waits until
  // they have closed and let go of it.
  const pendingSelect = useRef<(() => void) | undefined>(undefined)
  const runPendingSelect = () => {
    const run = pendingSelect.current
    pendingSelect.current = undefined
    run?.()
  }
  const sorted = ordered(items)
  const firstDanger = sorted.findIndex((item) => item.danger)

  const defaultTrigger = (
    <IconButton variant='ghost' size='sm' aria-label={label}>
      <MoreIcon />
    </IconButton>
  )

  if (isMobile) {
    const opener = cloneElement(trigger ?? defaultTrigger, {
      'aria-haspopup': 'dialog',
      'aria-expanded': open,
      onClick: () => {
        setOpen(true)
        onOpen?.()
      },
    } as object)

    return (
      <>
        {opener}
        <Drawer.Root
          variant='sheet'
          placement='bottom'
          open={open}
          onOpenChange={(e) => setOpen(e.open)}
          lazyMount
          unmountOnExit
          onExitComplete={runPendingSelect}
        >
          <Portal>
            <Drawer.Backdrop />
            <Drawer.Positioner>
              <Drawer.Content>
                <Drawer.Header>
                  <Drawer.Title>{title ?? label}</Drawer.Title>
                </Drawer.Header>
                <Drawer.Body>
                  {sorted.map((item) => {
                    const select = () => {
                      pendingSelect.current = item.onSelect
                      setOpen(false)
                    }
                    const rowProps = {
                      variant: 'sheet-row',
                      disabled: item.disabled,
                      'data-danger': item.danger ? 'true' : undefined,
                      'data-testid': item.testId,
                      multiline: !!item.description,
                      onClick: select,
                    } as const
                    return linkOf(item) ? (
                      <Button key={item.value} asChild {...rowProps}>
                        <a {...linkProps(item)}>
                          <ItemContent item={item} />
                        </a>
                      </Button>
                    ) : (
                      <Button key={item.value} {...rowProps}>
                        <ItemContent item={item} />
                      </Button>
                    )
                  })}
                  {/* ActionTrigger, not CloseTrigger: that one carries the corner close button's absolute position. Not
                      "Close": a vote page's own action has that name. */}
                  <Drawer.ActionTrigger asChild>
                    <Button variant='sheet-close'>{t('actions.cancel', { defaultValue: 'Cancel' })}</Button>
                  </Drawer.ActionTrigger>
                </Drawer.Body>
              </Drawer.Content>
            </Drawer.Positioner>
          </Portal>
        </Drawer.Root>
      </>
    )
  }

  return (
    // 6px under the trigger, as the boards place it.
    <Menu.Root
      variant='actions'
      positioning={{ placement: 'bottom-end', gutter: 6 }}
      onOpenChange={(e) => {
        if (e.open) onOpen?.()
        // The trigger takes its focus in a microtask after the close: the action runs a frame later
        else requestAnimationFrame(runPendingSelect)
      }}
    >
      <Menu.Trigger asChild aria-haspopup='menu'>
        {trigger ?? defaultTrigger}
      </Menu.Trigger>
      <Portal>
        <Menu.Positioner>
          <Menu.Content aria-label={label}>
            {sorted.map((item, index) => (
              <Fragment key={item.value}>
                {index === firstDanger && index > 0 && <Menu.Separator />}
                <Menu.Item
                  value={item.value}
                  disabled={item.disabled}
                  data-danger={item.danger ? 'true' : undefined}
                  data-described={item.description ? '' : undefined}
                  data-testid={item.testId}
                  onSelect={() => {
                    pendingSelect.current = item.onSelect
                  }}
                  asChild={!!linkOf(item)}
                >
                  {linkOf(item) ? (
                    <a {...linkProps(item)}>
                      <ItemContent item={item} />
                    </a>
                  ) : (
                    <ItemContent item={item} />
                  )}
                </Menu.Item>
              </Fragment>
            ))}
          </Menu.Content>
        </Menu.Positioner>
      </Portal>
    </Menu.Root>
  )
}
