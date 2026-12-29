import {
  Box,
  Button,
  chakra,
  Drawer,
  Icon,
  Menu,
  Portal,
  Stack,
  useControllableState,
  useMenuContext,
  useSlotRecipe,
} from '@chakra-ui/react'
import {
  cloneElement,
  createContext,
  isValidElement,
  type KeyboardEvent,
  type PointerEvent,
  type PropsWithChildren,
  type ReactElement,
  type ReactNode,
  type RefObject,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router'
import { Tooltip } from '~components/ui/Tooltip'
import { useIsDesktop, useIsMobile } from '~components/ui/useIsMobile'
import { CheckIcon, ChevronLeftIcon, type IconType } from '~theme/icons'

export type SheetMenuLayer = 'sheet' | 'menu'

export type SheetMenuRootProps = PropsWithChildren<{
  /** The accessible name of the menu, or of the sheet. */
  label: string
  /** A button. Its own `aria-haspopup` wins over the layer's (`menu`, `dialog`). */
  trigger: ReactElement
  /** `identity`: rows of a tile, a name and a note. `panel`: one-line rows. */
  variant?: 'panel' | 'identity'
  /** The dropdown's placement and distance from the trigger. */
  placement?: 'bottom-start' | 'bottom-end' | 'top-start' | 'top-end'
  gutter?: number
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** A tooltip on the trigger, to its right (an icon-only trigger). */
  tooltip?: string
  /** The name of the content shown. Changing it keeps the layer open and moves focus into the new content. */
  view?: string
  /** The `value` of the item that takes focus after a view change; the first one by default. */
  viewFocus?: string
  /** Given while a view has one to go back to: Escape calls it instead of closing. */
  onBack?: () => void
  /** The `value` of the item to start on when a key opens the dropdown, or when the layer is mounted already open. */
  initialFocus?: string
}>

type Select = (action: (() => void) | undefined, closes: boolean) => void

/** The parts Chakra's menu and drawer do not have, for the layer the menu is in. */
const useStyles = (props: { layer: SheetMenuLayer; variant: 'panel' | 'identity' }) =>
  useSlotRecipe({ key: 'sheetMenu' })(props)

type SheetMenuContext = {
  layer: SheetMenuLayer
  variant: 'panel' | 'identity'
  label: string
  select: Select
  styles: ReturnType<typeof useStyles>
}

const Context = createContext<SheetMenuContext | undefined>(undefined)

const useSheetMenu = () => {
  const context = useContext(Context)
  if (!context) throw new Error('SheetMenu parts need a SheetMenu.Root')
  return context
}

/** For the few places where the two layers have a different structure. */
export const useSheetMenuLayer = (): SheetMenuLayer => useSheetMenu().layer

type ViewFocusProps = {
  view?: string
  target?: string
  container: RefObject<HTMLDivElement | null>
  focus: (element: HTMLElement) => void
}

const useViewFocus = ({ view, target, container, focus }: ViewFocusProps) => {
  const shown = useRef(view)
  useEffect(() => {
    // Opening is the layer's own business: only a change of view while open moves focus
    if (shown.current === view) return
    shown.current = view
    const content = container.current
    const element =
      (target ? content?.querySelector<HTMLElement>(`[data-value="${target}"]`) : null) ??
      content?.querySelector<HTMLElement>('[data-value]')
    if (element) focus(element)
  })
}

// Ark menus keep DOM focus on the content and highlight an item
const MenuViewFocus = (props: Omit<ViewFocusProps, 'focus'>) => {
  const menu = useMenuContext()
  useViewFocus({
    ...props,
    focus: (element) => {
      props.container.current?.focus()
      menu.setHighlightedValue(element.dataset.value ?? null)
    },
  })
  return null
}

// Ark keeps DOM focus on the content, so `:focus-visible` can't tell a key from a pointer: the content says which of
// the two last moved the highlight.
const keyboardMark = {
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
    if (/^(Arrow|Home|End|Page)/.test(event.key)) event.currentTarget.setAttribute('data-keyboard', '')
  },
  onPointer: (event: PointerEvent<HTMLElement>) => event.currentTarget.removeAttribute('data-keyboard'),
}

// A pointer highlights nothing; a key starts on the asked item, once the machine has highlighted the first one
const MenuOpenFocus = ({ target }: { target?: string }) => {
  const menu = useMenuContext()
  useEffect(() => {
    if (!target) return
    const frame = requestAnimationFrame(() => menu.setHighlightedValue(target))
    return () => cancelAnimationFrame(frame)
    // Only as the menu opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return null
}

const SheetViewFocus = (props: Omit<ViewFocusProps, 'focus'>) => {
  useViewFocus({ ...props, focus: (element) => element.focus() })
  return null
}

const Root = ({
  label,
  trigger,
  variant = 'panel',
  placement = 'bottom-start',
  gutter = 6,
  open: openProp,
  onOpenChange,
  tooltip,
  view,
  viewFocus,
  onBack,
  initialFocus,
  children,
}: SheetMenuRootProps) => {
  // Behaviour, not look: a phone gets a bottom sheet. The dashboard is client-only, so the first render reads the screen
  const layer: SheetMenuLayer = useIsMobile({ ssr: false }) ? 'sheet' : 'menu'
  const [open, setOpen] = useControllableState({
    value: openProp,
    defaultValue: false,
    onChange: onOpenChange,
  })
  // Going back must not change the page under an open layer. And the frame swaps the sidebar's triggers for the top
  // bar's at `lg`, where one left open would hang from a hidden button
  const isDesktop = useIsDesktop({ ssr: false })
  const { pathname } = useLocation()
  const place = `${isDesktop} ${pathname}`
  const openedAt = useRef(place)
  useEffect(() => {
    if (openedAt.current === place) return
    openedAt.current = place
    setOpen(false)
  }, [place, setOpen])
  const triggerId = useId()
  const content = useRef<HTMLDivElement>(null)
  const [mountedOpen] = useState(open && !!initialFocus)
  const getTrigger = () => document.getElementById(triggerId)
  // How the trigger and the open layer were last used. Browsers draw a ring on the trigger as it gets focus back, also
  // after a tap, so the trigger says it was one (`data-pointer`, see the button recipe) until it is left.
  const [usedBy, setUsedBy] = useState<'key' | 'pointer'>()
  const lastUse = { onKeyDown: () => setUsedBy('key'), onPointerDown: () => setUsedBy('pointer') }
  const triggerProps = {
    ...lastUse,
    'aria-expanded': open,
    'data-pointer': usedBy === 'pointer' ? '' : undefined,
    onBlur: () => setUsedBy((last) => (last === 'pointer' ? undefined : last)),
  }
  // Tab leaves the menu from its trigger, as if it had never opened. Captured, because the machine stops the key.
  const leaveOnTab = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Tab') return
    event.stopPropagation()
    getTrigger()?.focus()
    setOpen(false)
  }
  // Both layers give focus back to the trigger as they close, so a chosen action waits until they have let go of it
  const pending = useRef<(() => void) | undefined>(undefined)
  const runPending = () => {
    const run = pending.current
    pending.current = undefined
    run?.()
  }
  const select: Select = (action, closes) => {
    if (!closes) return action?.()
    pending.current = action
    if (layer === 'sheet') setOpen(false)
  }
  const escape = (event: { preventDefault: () => void }) => {
    if (!onBack) return
    event.preventDefault()
    onBack()
  }
  const styles = useStyles({ layer, variant })
  const context = { layer, variant, label, select, styles }

  if (layer === 'sheet') {
    return (
      <Context.Provider value={context}>
        <Drawer.Root
          variant='sheet'
          placement='bottom'
          ids={{ trigger: triggerId }}
          open={open}
          onOpenChange={(e) => setOpen(e.open)}
          onEscapeKeyDown={escape}
          lazyMount
          unmountOnExit
          onExitComplete={runPending}
          // Mounted already open, the focus trap would take the first control and give focus back to nothing
          initialFocusEl={
            mountedOpen
              ? () => content.current?.querySelector<HTMLElement>(`[data-value="${initialFocus}"]`) ?? null
              : undefined
          }
          // Looked up as it closes: a rotation swaps the layer, and with it the trigger's element. Leaving while still
          // open, focus goes to the dropdown that takes over.
          finalFocusEl={() => (open ? content.current : getTrigger())}
        >
          <Drawer.Trigger asChild {...triggerProps}>
            {trigger}
          </Drawer.Trigger>
          <Portal>
            <Drawer.Backdrop />
            <Drawer.Positioner>
              <Drawer.Content aria-label={label} aria-labelledby='' {...lastUse}>
                <Drawer.Body ref={content}>
                  {children}
                  <SheetViewFocus view={view} target={viewFocus} container={content} />
                </Drawer.Body>
              </Drawer.Content>
            </Drawer.Positioner>
          </Portal>
        </Drawer.Root>
      </Context.Provider>
    )
  }

  return (
    <Context.Provider value={context}>
      <Menu.Root
        variant={variant}
        ids={{ trigger: triggerId }}
        open={open}
        positioning={{ placement, gutter }}
        onOpenChange={(e) => setOpen(e.open)}
        onExitComplete={runPending}
        onEscapeKeyDown={escape}
        defaultHighlightedValue={mountedOpen ? initialFocus : undefined}
        loopFocus
        lazyMount
        unmountOnExit
      >
        {/* The shared id makes one button the trigger of both the tooltip and the menu */}
        <Tooltip
          content={tooltip}
          disabled={!tooltip}
          open={open ? false : undefined}
          ids={{ trigger: triggerId }}
          positioning={{ placement: 'right' }}
        >
          <Menu.Trigger asChild {...triggerProps}>
            {trigger}
          </Menu.Trigger>
        </Tooltip>
        <Portal>
          <Menu.Positioner>
            <Menu.Content
              ref={content}
              aria-label={label}
              aria-labelledby=''
              onKeyDownCapture={leaveOnTab}
              onKeyDown={(event) => {
                lastUse.onKeyDown()
                keyboardMark.onKeyDown(event)
              }}
              onPointerDown={(event) => {
                lastUse.onPointerDown()
                keyboardMark.onPointer(event)
              }}
              onPointerMove={keyboardMark.onPointer}
            >
              {children}
              <MenuOpenFocus target={usedBy === 'key' ? initialFocus : undefined} />
              <MenuViewFocus view={view} target={viewFocus} container={content} />
            </Menu.Content>
          </Menu.Positioner>
        </Portal>
      </Menu.Root>
    </Context.Provider>
  )
}

/** A title alone is the sheet's title and the dropdown's caption; with a description, a name over its address. */
const Head = ({ title, description }: { title: string; description?: string }) => {
  const { layer, styles } = useSheetMenu()

  if (layer === 'sheet') {
    return (
      <Drawer.Header css={description ? styles.head : styles.caption}>
        <Drawer.Title css={styles.title}>{title}</Drawer.Title>
        {description && (
          <Drawer.Description css={styles.note} title={description}>
            {description}
          </Drawer.Description>
        )}
      </Drawer.Header>
    )
  }

  // It only repeats the menu's name
  if (!description) {
    return (
      <Box css={styles.caption} data-caption='' aria-hidden>
        <chakra.span truncate>{title}</chakra.span>
      </Box>
    )
  }

  return (
    <Box css={styles.head}>
      <chakra.span css={styles.title}>{title}</chakra.span>
      <chakra.span css={styles.note} title={description}>
        {description}
      </chakra.span>
    </Box>
  )
}

// Ark names menus and groups after their trigger or a label part: an empty `aria-labelledby` lets `aria-label` stand
const Group = ({ children }: PropsWithChildren) => {
  const { layer, styles } = useSheetMenu()
  return layer === 'sheet' ? (
    <Stack gap='0'>{children}</Stack>
  ) : (
    <Menu.ItemGroup css={styles.group} aria-labelledby=''>
      {children}
    </Menu.ItemGroup>
  )
}

// The sheet rules off every row itself
const Separator = () => {
  const { layer, styles } = useSheetMenu()
  return layer === 'sheet' ? null : <Menu.Separator css={styles.separator} />
}

const rowVariant = { panel: 'sheet-item', identity: 'sheet-identity' } as const

type ItemProps = {
  value: string
  onSelect?: () => void
  /** The child is the row's element (a link); it keeps its own content. */
  asChild?: boolean
  closeOnSelect?: boolean
  /** Drawn at the row's end: a value, a chevron. */
  trailing?: ReactNode
  'aria-label'?: string
  /** Set on an item that swaps the view for another menu. */
  'aria-haspopup'?: 'menu'
  children: ReactNode
}

const Trailing = ({ children }: PropsWithChildren) => (
  <chakra.span css={useSheetMenu().styles.trailing}>{children}</chakra.span>
)

const withTrailing = (children: ReactNode, trailing: ReactNode, asChild?: boolean) => {
  if (!trailing) return children
  const end = <Trailing>{trailing}</Trailing>
  if (asChild && isValidElement<PropsWithChildren>(children))
    return cloneElement(children, undefined, children.props.children, end)
  return (
    <>
      {children}
      {end}
    </>
  )
}

const Item = ({ value, onSelect, asChild, closeOnSelect = true, trailing, children, ...props }: ItemProps) => {
  const { layer, variant, select } = useSheetMenu()
  const content = withTrailing(children, trailing, asChild)

  if (layer === 'sheet') {
    return (
      <Button
        variant={rowVariant[variant]}
        data-value={value}
        asChild={asChild}
        onClick={() => select(onSelect, closeOnSelect)}
        {...props}
      >
        {content}
      </Button>
    )
  }

  return (
    <Menu.Item
      value={value}
      data-value={value}
      asChild={asChild}
      // A link is a tab stop of its own, and focus on it would part from the highlight that Enter acts on
      tabIndex={asChild ? -1 : undefined}
      closeOnSelect={closeOnSelect}
      onSelect={() => select(onSelect, closeOnSelect)}
      {...props}
    >
      {content}
    </Menu.Item>
  )
}

type RadioContext = { value: string; choose: (value: string) => void; closeOnSelect: boolean }

const Radios = createContext<RadioContext | undefined>(undefined)

type RadioGroupProps = PropsWithChildren<{
  value: string
  /** Called only for another value than the current one. */
  onValueChange: (value: string) => void
  /** Called when the current one is chosen again. */
  onReselect?: () => void
  closeOnSelect?: boolean
  /** Defaults to the menu's name. */
  'aria-label'?: string
}>

const RadioGroup = ({
  value,
  onValueChange,
  onReselect,
  closeOnSelect = true,
  children,
  ...props
}: RadioGroupProps) => {
  const { layer, label, select, styles } = useSheetMenu()
  const choose = (next: string) => select(next === value ? onReselect : () => onValueChange(next), closeOnSelect)
  const name = props['aria-label'] ?? label

  return (
    <Radios.Provider value={{ value, choose, closeOnSelect }}>
      {layer === 'sheet' ? (
        <Stack gap='0' role='radiogroup' aria-label={name}>
          {children}
        </Stack>
      ) : (
        <Menu.RadioItemGroup
          css={styles.group}
          value={value}
          onValueChange={(e) => choose(e.value)}
          aria-label={name}
          aria-labelledby=''
        >
          {children}
        </Menu.RadioItemGroup>
      )}
    </Radios.Provider>
  )
}

const Check = () => <Icon as={CheckIcon} css={useSheetMenu().styles.check} />

const RadioItem = ({ value, children, lang }: PropsWithChildren<{ value: string; lang?: string }>) => {
  const { layer, variant } = useSheetMenu()
  const radios = useContext(Radios)
  if (!radios) throw new Error('SheetMenu.RadioItem needs a SheetMenu.RadioGroup')
  const checked = radios.value === value

  if (layer === 'sheet') {
    return (
      <Button
        variant={rowVariant[variant]}
        role='radio'
        aria-checked={checked}
        data-value={value}
        lang={lang}
        onClick={() => radios.choose(value)}
      >
        {children}
        {checked && <Check />}
      </Button>
    )
  }

  return (
    <Menu.RadioItem value={value} data-value={value} lang={lang} closeOnSelect={radios.closeOnSelect}>
      {children}
      <Menu.ItemIndicator>
        <Check />
      </Menu.ItemIndicator>
    </Menu.RadioItem>
  )
}

/** The row that returns from a view; the sheet draws it where its title was. */
const Back = ({
  onSelect,
  children,
  ...props
}: {
  onSelect: () => void
  'aria-label': string
  children: ReactNode
}) => {
  const { layer, select, styles } = useSheetMenu()

  if (layer === 'sheet') {
    return (
      <Drawer.Header css={styles.viewHead}>
        <Button variant='sheet-back' data-value='back' onClick={onSelect} {...props}>
          <Icon as={ChevronLeftIcon} />
          {children}
        </Button>
      </Drawer.Header>
    )
  }

  return (
    <Group>
      <Menu.Item
        css={styles.back}
        value='back'
        data-value='back'
        closeOnSelect={false}
        onSelect={() => select(onSelect, false)}
        {...props}
      >
        <Icon as={ChevronLeftIcon} />
        {children}
      </Menu.Item>
    </Group>
  )
}

export type SheetMenuSegment<T extends string> = { value: T; label: string; icon: IconType }

type SegmentsProps<T extends string> = {
  label: string
  value: T
  /** Three: the recipe's indicator is a third of the track. */
  options: [SheetMenuSegment<T>, SheetMenuSegment<T>, SheetMenuSegment<T>]
  onValueChange: (value: T) => void
}

/** One of three, each an icon named by its label: choosing leaves the menu open. */
const Segments = <T extends string>({ label, value, options, onValueChange }: SegmentsProps<T>) => {
  const { layer, styles } = useSheetMenu()
  const choose = (next: string) => {
    const option = options.find((o) => o.value === next)
    if (option) onValueChange(option.value)
  }
  const indicator = <Box css={styles.indicator} data-at={options.findIndex((o) => o.value === value)} aria-hidden />
  if (layer === 'sheet') {
    return (
      <Box css={styles.segments}>
        <chakra.span css={styles.label} aria-hidden>
          {label}
        </chakra.span>
        <Box css={styles.track} role='radiogroup' aria-label={label}>
          {indicator}
          {options.map((option) => (
            <chakra.button
              key={option.value}
              css={styles.segment}
              type='button'
              role='radio'
              aria-checked={option.value === value}
              aria-label={option.label}
              title={option.label}
              data-value={option.value}
              onClick={() => choose(option.value)}
            >
              <Icon as={option.icon} />
            </chakra.button>
          ))}
        </Box>
      </Box>
    )
  }

  return (
    <Menu.RadioItemGroup
      css={styles.segments}
      data-segments=''
      value={value}
      onValueChange={(e) => choose(e.value)}
      aria-label={label}
      aria-labelledby=''
    >
      <chakra.span css={styles.label} aria-hidden>
        {label}
      </chakra.span>
      <Box css={styles.track}>
        {indicator}
        {options.map((option) => (
          <Menu.RadioItem
            key={option.value}
            // An item for the arrow keys, without the look of a row
            unstyled
            css={styles.segment}
            value={option.value}
            data-value={option.value}
            aria-label={option.label}
            title={option.label}
            closeOnSelect={false}
          >
            <Icon as={option.icon} />
          </Menu.RadioItem>
        ))}
      </Box>
    </Menu.RadioItemGroup>
  )
}

export type SheetMenuLink = { value: string; label: string; href: string }

/** Small links at the menu's foot, opening in a new tab. */
const Links = ({ links }: { links: SheetMenuLink[] }) => {
  const { layer, styles } = useSheetMenu()
  if (!links.length) return null

  return (
    <Box css={styles.links}>
      {links.map(({ value, label, href }) => {
        const anchor = { href, target: '_blank', rel: 'noopener noreferrer', children: label }
        return layer === 'sheet' ? (
          <chakra.a key={value} css={styles.link} {...anchor} />
        ) : (
          <Menu.Item key={value} unstyled css={styles.link} value={value} data-value={value} tabIndex={-1} asChild>
            <a {...anchor} />
          </Menu.Item>
        )
      })}
    </Box>
  )
}

/** Content that is no item. */
const Slot = ({ children }: PropsWithChildren) => <Box data-slot=''>{children}</Box>

/** The sheet's closing button; a dropdown has none. */
const Close = () => {
  const { t } = useTranslation()
  if (useSheetMenu().layer !== 'sheet') return null

  return (
    <Drawer.ActionTrigger asChild>
      <Button variant='sheet-close'>{t('close', { defaultValue: 'Close' })}</Button>
    </Drawer.ActionTrigger>
  )
}

/**
 * A menu that is a dropdown from `md` and a bottom sheet below it: a feature writes its content once, and each part
 * draws itself for the layer it is in.
 */
export const SheetMenu = {
  Root,
  Head,
  Back,
  Group,
  Separator,
  Item,
  RadioGroup,
  RadioItem,
  Segments,
  Links,
  Slot,
  Close,
}
