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
} from '@chakra-ui/react'
import {
  cloneElement,
  createContext,
  isValidElement,
  type PropsWithChildren,
  type ReactElement,
  type ReactNode,
  type RefObject,
  useContext,
  useEffect,
  useId,
  useRef,
} from 'react'
import { useTranslation } from 'react-i18next'
import { Tooltip } from '~components/ui/Tooltip'
import { useIsDesktop, useIsMobile } from '~components/ui/useIsMobile'
import { CheckIcon } from '~theme/icons'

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
}>

type Select = (action: (() => void) | undefined, closes: boolean) => void

type SheetMenuContext = {
  layer: SheetMenuLayer
  variant: 'panel' | 'identity'
  label: string
  select: Select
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
  children,
}: SheetMenuRootProps) => {
  // Behaviour, not look: a phone gets a bottom sheet. The dashboard is client-only, so the first render reads the screen
  const layer: SheetMenuLayer = useIsMobile({ ssr: false }) ? 'sheet' : 'menu'
  const [open, setOpen] = useControllableState({
    value: openProp,
    defaultValue: false,
    onChange: onOpenChange,
  })
  // The frame swaps the sidebar's triggers for the top bar's at `lg`: a layer left open would hang from a hidden one
  const isDesktop = useIsDesktop({ ssr: false })
  const wasDesktop = useRef(isDesktop)
  useEffect(() => {
    if (wasDesktop.current === isDesktop) return
    wasDesktop.current = isDesktop
    setOpen(false)
  }, [isDesktop, setOpen])
  const triggerId = useId()
  const content = useRef<HTMLDivElement>(null)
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
  const context = { layer, variant, label, select }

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
        >
          <Drawer.Trigger asChild>{trigger}</Drawer.Trigger>
          <Portal>
            <Drawer.Backdrop />
            <Drawer.Positioner>
              <Drawer.Content aria-label={label} aria-labelledby=''>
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
          <Menu.Trigger asChild>{trigger}</Menu.Trigger>
        </Tooltip>
        <Portal>
          <Menu.Positioner>
            <Menu.Content ref={content} aria-label={label} aria-labelledby=''>
              {children}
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
  const { layer } = useSheetMenu()

  if (layer === 'sheet') {
    return (
      <Drawer.Header data-head={description ? 'described' : 'title'}>
        <Drawer.Title>{title}</Drawer.Title>
        {description && <Drawer.Description>{description}</Drawer.Description>}
      </Drawer.Header>
    )
  }

  return (
    // A caption only repeats the menu's name
    <Box data-head={description ? 'who' : 'caption'} aria-hidden={description ? undefined : true}>
      <chakra.span truncate>{title}</chakra.span>
      {description && (
        <chakra.span truncate title={description}>
          {description}
        </chakra.span>
      )}
    </Box>
  )
}

// Ark names menus and groups after their trigger or a label part: an empty `aria-labelledby` lets `aria-label` stand
const Group = ({ children }: PropsWithChildren) => {
  const { layer } = useSheetMenu()
  return layer === 'sheet' ? (
    <Stack gap='0'>{children}</Stack>
  ) : (
    <Menu.ItemGroup aria-labelledby=''>{children}</Menu.ItemGroup>
  )
}

// The sheet rules off every row itself
const Separator = () => (useSheetMenu().layer === 'sheet' ? null : <Menu.Separator />)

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
  children: ReactNode
}

const withTrailing = (children: ReactNode, trailing: ReactNode, asChild?: boolean) => {
  if (!trailing) return children
  const end = <chakra.span data-trailing=''>{trailing}</chakra.span>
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
  closeOnSelect?: boolean
  /** Defaults to the menu's name. */
  'aria-label'?: string
}>

const RadioGroup = ({ value, onValueChange, closeOnSelect = true, children, ...props }: RadioGroupProps) => {
  const { layer, label, select } = useSheetMenu()
  const choose = (next: string) => select(next === value ? undefined : () => onValueChange(next), closeOnSelect)
  const name = props['aria-label'] ?? label

  return (
    <Radios.Provider value={{ value, choose, closeOnSelect }}>
      {layer === 'sheet' ? (
        <Stack gap='0' role='radiogroup' aria-label={name}>
          {children}
        </Stack>
      ) : (
        <Menu.RadioItemGroup value={value} onValueChange={(e) => choose(e.value)} aria-label={name} aria-labelledby=''>
          {children}
        </Menu.RadioItemGroup>
      )}
    </Radios.Provider>
  )
}

const Check = () => <Icon as={CheckIcon} data-check='' />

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
        {checked && (
          <chakra.span data-trailing=''>
            <Check />
          </chakra.span>
        )}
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

/** Content that is no item (the legal links). */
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
export const SheetMenu = { Root, Head, Group, Separator, Item, RadioGroup, RadioItem, Slot, Close }
