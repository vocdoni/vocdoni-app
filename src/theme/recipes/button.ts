import { defaultConfig, defineRecipe, defineStyle, type SystemStyleObject } from '@chakra-ui/react'
import { solidEdge } from './solidEdge'
import { touchTarget } from './touchTarget'

// Chakra's own variants and sizes, spread into the app ones built on them, so both stay in step.
type StyleMap = Record<string, SystemStyleObject>
const stockVariants = defaultConfig.theme?.recipes?.button?.variants
const stock = (stockVariants?.variant ?? {}) as StyleMap

// The focus ring (`focusRing` below) drawn inside a control that has no room around it.
const innerRing = { outlineOffset: '[calc(-1 * {borderWidths.focusRing})]' } as const

// Fil has two control heights; `control.md` is the 34px default. Below `lg` a control grows to a touch target: 40px on
// a tablet, 44px on a phone, and its text from 13.5px to 14px and 15px (`control-touch`).
const touchHeight = { base: 'control.touch', md: 'control.tablet', lg: 'control.md' } as const
// Its sides follow the guide too: 16px on a phone, 14px on a tablet, 12px from `lg`.
const controlSize = defineStyle({
  h: touchHeight,
  minW: touchHeight,
  px: { base: '4', md: '3.5', lg: '3' },
  textStyle: 'control-touch',
  gap: '2',
  // The guide's buttons carry a 14px icon from `lg`.
  _icon: { width: { base: 'icon.sm', lg: '3.5' }, height: { base: 'icon.sm', lg: '3.5' } },
})
// The compact size is the 28px one on a desktop. An icon button is drawn at it, so its hit area is 44px, 40px, 28px
// (the icon keeps its size).
const compactHeight = { base: 'control.touch', md: 'control.tablet', lg: '7' } as const
const compactSize = defineStyle({ ...controlSize, h: compactHeight, minW: compactHeight })

// Chakra's sizes keep their names so call sites work: the four large ones draw the control, the small ones the compact.
const sizes: StyleMap = {
  '2xs': compactSize,
  xs: compactSize,
  sm: compactSize,
  md: controlSize,
  lg: controlSize,
  xl: controlSize,
  '2xl': controlSize,
}

// A secondary offered inside a message panel ("Book a call"): 30px with 13px text from `lg`, the touch heights below.
const asideSize = defineStyle({
  ...controlSize,
  h: { base: 'control.touch', md: 'control.tablet', lg: 'control.choice' },
  px: '2.5',
  textStyle: undefined,
  fontSize: { base: 'item', md: 'md', lg: 'sm' },
  lineHeight: 'moderate',
  letterSpacing: 'body',
  _focusVisible: innerRing,
})

// A 24px icon button from `lg` with a 14px icon (a floating card's close); touch heights below.
const miniHeight = { base: 'control.touch', md: 'control.tablet', lg: '6' } as const
const miniSize = defineStyle({
  h: miniHeight,
  minW: miniHeight,
  px: '0',
  borderRadius: 'sm',
  // Above the `Icon` recipe's specificity, as in `navSize`.
  '& svg': { width: '3.5', height: '3.5' },
})

// A focus ring is an outline of the palette's ring colour, offset 1px from the control.
const focusRing = defineStyle({
  // `outlineWidth` has no token category in Chakra: a bare 'focusRing' is dropped, so it is a reference.
  outlineWidth: '{borderWidths.focusRing}',
  outlineStyle: '[solid]',
  outlineColor: 'colorPalette.focusRing',
  outlineOffset: '[1px]',
})

// The app's primary: the palette's fill, with a hairline inside its edge only when that fill is too pale for the page
// (`solidEdge`). On hover it darkens: the brand palette has its own hover (slot `solidHover`), any other palette
// mixes its fill 12% towards black.
const solidHover =
  '[var(--chakra-colors-color-palette-solid-hover, color-mix(in oklab, {colors.colorPalette.solid} 88%, black))]'
const solid = defineStyle({
  bg: 'colorPalette.solid',
  color: 'colorPalette.contrast',
  borderColor: 'transparent',
  boxShadow: solidEdge,
  _hover: { bg: solidHover },
  _expanded: { bg: solidHover },
  // Grey only for a truly disabled button: Chakra sets `disabled` on a loading one too, which keeps its fill.
  _disabled: {
    '&:not([data-loading])': { bg: 'bg.emphasized', color: 'fg.subtle', opacity: '[1]', boxShadow: '[none]' },
    '&[data-loading]': { opacity: '[1]', cursor: '[progress]' },
  },
})

const PANEL_HOVER = '[linear-gradient({colors.state.hover.bg}, {colors.state.hover.bg})]'

// The secondary: a panel with a 1px ring instead of a border.
const outline = defineStyle({
  // Chakra's outline variant draws a 1px border; the ring replaces it.
  borderWidth: '[0]',
  bg: 'surface.control',
  color: 'fg',
  boxShadow: 'shadow.control',
  // The hover tint is laid over the panel, not in its place: alone it is translucent, and on the grey page the
  // button would lose its fill and its ring would read heavier.
  _hover: { bg: 'surface.control', bgImage: PANEL_HOVER },
  _expanded: { bg: 'surface.control', bgImage: PANEL_HOVER },
  // A loading secondary keeps its ring and ink; only a truly disabled one fades.
  _disabled: { '&[data-loading]': { opacity: '[1]', cursor: '[progress]' } },
})

// The boards' `.btn.off`: an action that exists but is not available now. Set `aria-disabled` with it, not `disabled`,
// so it stays focusable and its reason reaches a screen reader. Sunken fill, no ring, no hover; deeper from `lg`.
const off = defineStyle({
  bg: { base: 'bg.muted', lg: 'bg.emphasized' },
  color: { base: 'fg.subtle', lg: 'fg.muted' },
  cursor: 'unavailable',
  _disabled: { opacity: 'opaque', cursor: 'unavailable' },
})

// Discreet: no fill until hovered.
const ghost = defineStyle({
  bg: 'transparent',
  color: 'fg.muted',
  _hover: { bg: 'state.hover.bg', color: 'fg' },
  _expanded: { bg: 'state.hover.bg', color: 'fg' },
})

// An icon button that folds the region it sits in: a ghost that does not draw `aria-expanded`, since the region itself
// shows the state and an expanded one would rest filled.
const collapse = defineStyle({
  borderRadius: 'sm',
  bg: 'transparent',
  color: 'fg.muted',
  _hover: ghost._hover,
})

const subtle = defineStyle({
  bg: 'bg.muted',
  color: 'fg',
  _hover: { bg: 'bg.emphasized' },
  _expanded: { bg: 'bg.emphasized' },
})

// No `fontSize` here: every size sets a `textStyle`, which would override it anyway.
const baseStyle = defineStyle({
  minW: '0',
  fontWeight: 'medium-plus',
  borderRadius: 'l2',
  borderWidth: '[0]',
  _focusVisible: focusRing,
  _currentPage: {
    fontWeight: 'bold',
    backgroundColor: 'state.current.bg',
  },
  _selected: {
    fontWeight: 'bold',
  },
})

// Text-only action inside a sentence.
const link = defineStyle({
  textAlign: 'left',
  w: 'auto',
  h: 'auto',
  p: '0',
  verticalAlign: 'unset',
  color: 'accent.fg',
  fontWeight: 'medium-plus',
  _hover: {
    color: 'accent.fg.hover',
  },
})

// Same, always underlined and in the palette colour (e.g. "Check again" after a failed check).
const linkUnderline = defineStyle({
  ...stock.plain,
  h: 'auto',
  p: '0',
  textDecoration: 'underline',
})

// Reads as the text around it: no box, the parent's line height. The base of `text-link` and `text-action`.
const text = defineStyle({
  h: 'auto',
  minW: '0',
  p: '0',
  borderWidth: '[0]',
  // One level down: the size's `textStyle` is applied after a plain `lineHeight` and would win.
  '&': { lineHeight: '[inherit]' },
  whiteSpace: 'normal',
  fontWeight: 'normal',
})

// Same, in the accent colour, for a count that opens its list.
const textLink = defineStyle({
  ...text,
  color: 'accent.fg',
  fontWeight: 'medium-plus',
  _hover: {
    color: 'accent.fg.hover',
  },
})

// Underlined text in the vote's link tone, sized by the text around it: an action inside a sentence, as the agenda's
// "Mostra-les" (board V4VoterWideLive 1b). Its hit area still reaches 44px (`touchTarget`).
const textAction = defineStyle({
  ...touchTarget,
  h: 'auto',
  minW: '0',
  p: '0',
  bg: 'transparent',
  // One level down: the size's `textStyle` is applied after a plain value and would win.
  '&': { fontSize: '[inherit]', lineHeight: '[inherit]' },
  fontWeight: 'medium-plus',
  color: 'accent.fg',
  textDecoration: 'underline',
  textUnderlineOffset: '[0.2em]',
  whiteSpace: 'normal',
  _hover: { color: 'accent.fg.hover' },
})

// A column header that sorts its table: the header's own small text, a hover fill and one icon. The active one carries
// `data-selected` (its `th` carries `aria-sort`) and is in ink.
const sort = defineStyle({
  ...touchTarget,
  bg: 'transparent',
  color: 'fg.subtle',
  fontWeight: 'medium',
  borderRadius: 'sm',
  _hover: { bg: 'state.hover.bg' },
  _icon: { color: 'fg.faint' },
  _selected: { color: 'fg', fontWeight: 'semibold', _icon: { color: 'fg' } },
})

// A navigation row. Its measures follow the screen whatever the size (see the compound variants): a 44px touch row
// with a 20px icon below `lg`, where it sits in the drawer, and a 32px one with a 16px icon in the sidebar.
const navItem = defineStyle({
  display: 'flex',
  justifyContent: 'start',
  alignItems: 'center',
  py: '0',
  borderRadius: { base: 'md', lg: 'sm' },
  fontWeight: 'normal-plus',
  color: 'fg.muted',
  _icon: { color: 'fg.subtle' },
  _hover: {
    bg: 'state.hover.bg',
  },
  _currentPage: {
    bg: 'state.current.bg',
    color: 'fg',
    fontWeight: 'medium-plus',
    _icon: { color: 'fg' },
    // Not the lighter fill of the rows that are not open.
    _hover: { bg: 'state.current.bg' },
  },
  _focusVisible: innerRing,
  // The collapsed sidebar: the icon alone, centred.
  '&[data-collapsed]': { justifyContent: 'center', px: '0' },
  // A quiet accent dot at the row's end (`data-dot`), for something to look at; on the icon's corner, ringed with the
  // sidebar's fill, once collapsed.
  position: 'relative',
  '& [data-dot]': {
    position: 'absolute',
    insetY: '0',
    my: 'auto',
    insetEnd: '2.5',
    boxSize: 'dot',
    borderRadius: 'full',
    bg: 'accent.solid',
    pointerEvents: 'none',
    animationName: 'fade-in',
    animationDuration: 'slow',
    animationTimingFunction: 'ease-out',
    _motionReduce: { animation: '[none]' },
  },
  '&[data-collapsed] [data-dot]': {
    insetY: '[auto]',
    top: '1',
    my: '0',
    insetEnd: '[calc({spacing.1} + {spacing.seam})]',
    boxShadow: '[0 0 0 {borderWidths.thick} {colors.surface.sidebar}]',
  },
})

// Full-width row of a popover menu.
const menuItem = defineStyle({
  w: 'full',
  px: '2',
  py: '1.5',
  display: 'flex',
  justifyContent: 'start',
  bg: 'transparent',
  fontWeight: 'normal',
  _hover: {
    bg: 'state.hover.bg',
  },
})

// A row of a bottom sheet (ui/ResponsiveMenu on a phone), under a rule, with an 18px muted icon; a destructive one
// carries `data-danger` and is in the danger colour, icon too. The height and text are set by the compound variants
// below. The 6px inset is the boards' (their rows are buttons with the browser's padding).
const sheetRow = defineStyle({
  ...menuItem,
  px: '1.5',
  py: '0',
  gap: '3',
  borderRadius: 'none',
  borderTopWidth: 'hairline',
  borderTopColor: 'border',
  color: 'fg',
  fontWeight: 'medium',
  _hover: { bg: 'transparent' },
  _icon: { color: 'fg.subtle' },
  '&[data-danger]': { color: 'danger.action', _icon: { color: 'danger.action' } },
})

// The rows of ui/SheetMenu's sheet: an action (52px) and an identity (60px), flush with the sheet's own padding.
// `data-check` marks the chosen row's tick, in ink.
const sheetItem = defineStyle({
  ...sheetRow,
  px: '0',
  letterSpacing: 'body',
  // The sheet's body scrolls, which would clip an outer ring at its sides.
  _focusVisible: innerRing,
  '& [data-check]': { color: 'fg' },
  '& [data-trailing]': {
    ms: 'auto',
    display: 'flex',
    alignItems: 'center',
    gap: '2',
    textStyle: 'control-touch',
    fontWeight: 'normal',
    color: 'fg.subtle',
  },
})

const sheetIdentity = defineStyle({
  ...sheetItem,
  textAlign: 'start',
  fontWeight: 'medium-plus',
  _icon: { color: 'fg' },
})

// The two buttons below open a ui/SheetMenu, which marks focus given back after a pointer or a touch: no ring, which
// browsers would draw. They are only disabled while who they name loads, and their placeholder says so, not a fade.
const menuTrigger = {
  '&[data-pointer]': { outline: '[none]' },
  _disabled: { opacity: 'opaque', cursor: '[progress]' },
} as const

// The button that names whose frame this is and opens the picker. Below `lg` (the top bar) it is bare and takes the
// current fill while open; from `lg` (the sidebar) it is a ringed control that does not change when open.
const identity = defineStyle({
  justifyContent: 'flex-start',
  alignItems: 'center',
  textAlign: 'start',
  bg: { base: 'transparent', lg: 'surface.control' },
  color: 'fg',
  boxShadow: { base: '[none]', lg: 'shadow.control' },
  _expanded: { bg: { base: 'state.current.bg', lg: 'surface.control' } },
  // A button resets the page's tracking, which the bar's name has and the sidebar's has not.
  letterSpacing: { base: 'body', lg: 'none' },
  '& > svg': { color: 'fg.subtle' },
  ...menuTrigger,
})

// The button that names who is signed in and opens their menu. Below `lg` (the top bar) it is a round target around
// the avatar, filled while open; from `lg` (the sidebar's foot) a row under a rule that never fills.
const account = defineStyle({
  alignItems: 'center',
  textAlign: 'start',
  bg: 'transparent',
  color: 'fg',
  _expanded: { bg: { base: 'state.current.bg', lg: 'transparent' } },
  '& [data-part=name]': { flex: '1', minW: '0', fontWeight: 'medium' },
  '& [data-part=note]': { color: 'fg.subtle' },
  ...menuTrigger,
})

// The way back from a view of a bottom sheet, standing where the title was.
const sheetBack = defineStyle({
  bg: 'transparent',
  color: 'fg',
})

// The same tint as PANEL_HOVER, one step deeper, for a press.
const PANEL_PRESSED = '[linear-gradient({colors.state.selected.bg}, {colors.state.selected.bg})]'

// An answer that is a button, with what it does inside it: the secondary's panel and ring, two lines from the start.
const choice = defineStyle({
  ...outline,
  w: 'full',
  justifyContent: 'flex-start',
  textAlign: 'start',
  whiteSpace: 'normal',
  _active: { bg: 'surface.control', bgImage: PANEL_PRESSED },
  // Neither a loading nor a disabled answer answers the pointer.
  _disabled: { bgImage: '[none]', '&[data-loading]': { opacity: '[1]', cursor: '[progress]' } },
  '& [data-part=text]': {
    flex: '1',
    minW: '0',
    display: 'flex',
    flexDirection: 'column',
    gap: '1',
    overflowWrap: 'anywhere',
  },
  '& [data-part=title]': { fontSize: { base: 'item', lg: 'md' }, lineHeight: 'moderate', fontWeight: 'semibold' },
  '& [data-part=description]': {
    textStyle: { base: 'body', md: 'body-sm' },
    fontWeight: 'normal',
    color: 'fg.muted',
    textWrap: 'pretty',
  },
})

// The sheet's closing button: a full-width secondary at the touch height.
// The sheet's body scrolls, which clips an outer ring on three sides: the same ring, drawn inside the button.
const sheetClose = defineStyle({
  ...outline,
  boxShadow: '[inset 0 0 0 {borderWidths.hairline} {colors.border.emphasized}]',
  w: 'full',
  justifyContent: 'center',
  mt: '2',
})

// A page header's "More" menu button: below `lg` the "…" icon alone, borderless and square (a ghost icon button);
// from `lg` a labelled secondary: its word, then a 15px muted chevron, with a tighter end. The button shows its word
// and chevron from `lg` and the icon below it (`hideBelow` / `hideFrom` on its children), keeping one name at every
// width. Sides and icons in a compound variant.
const more = defineStyle({
  bg: { base: 'transparent', lg: 'surface.control' },
  color: { base: 'fg.muted', lg: 'fg' },
  boxShadow: { base: '[none]', lg: 'shadow.control' },
  _hover: { bg: { base: 'state.hover.bg', lg: 'surface.control' }, bgImage: { lg: PANEL_HOVER }, color: 'fg' },
  _expanded: { bg: { base: 'state.hover.bg', lg: 'surface.control' }, bgImage: { lg: PANEL_HOVER }, color: 'fg' },
})

// One option of a segmented switch; the selected one carries `aria-pressed`.
const segment = defineStyle({
  ...ghost,
  borderRadius: 'l1',
  fontWeight: 'medium',
  _pressed: {
    bg: 'segment.selected',
    color: 'fg',
    fontWeight: 'semibold',
    boxShadow: '[0 0 0 {borderWidths.hairline} {colors.border}]',
    _hover: { bg: 'segment.selected' },
  },
})

// A filter chip in a group (votes by state); the chosen one carries `aria-pressed`. Use at `size='sm'`. Its height
// and text are set by the compound variant below: 36px, 32px, 28px.
// A border, not a ring: the guide's chip is 1px wider each side than its padding (transparent when chosen).
const chip = defineStyle({
  ...ghost,
  color: 'fg.muted',
  bg: 'bg.panel',
  fontWeight: 'medium-plus',
  borderWidth: 'hairline',
  borderColor: 'border.strong',
  _hover: { bg: 'state.hover.bg' },
  _pressed: {
    bg: 'state.selected.bg',
    color: 'fg',
    borderColor: 'transparent',
    _hover: { bg: 'state.selected.bg' },
  },
  // The dark boards: no fill and the softer hairline; the chosen chip keeps its selected fill.
  _dark: {
    bg: 'transparent',
    borderColor: 'border.emphasized',
    _hover: { bg: 'state.hover.bg' },
    _pressed: { bg: 'state.selected.bg', borderColor: 'transparent', _hover: { bg: 'state.selected.bg' } },
  },
})

// Show/hide toggle for a section, flush with the content it folds.
const disclosure = defineStyle({
  color: 'fg.muted',
  px: '0',
})

// A `text` action that stays quiet until pointed at: muted, underlined on hover. On phones its 44px target
// would grow the row it sits in, so the negative margin takes that back (the row's padding absorbs it).
// It takes no `size`: a size sets the padding and height this variant sets.
const quiet = defineStyle({
  ...text,
  minH: { base: '11', md: '6' },
  my: { base: '-2.5', md: '0' },
  color: 'fg.muted',
  textAlign: 'start',
  _hover: {
    color: 'fg',
    textDecoration: 'underline',
  },
})

// The secondary for an action that deletes or ends something (revoke a key).
const danger = defineStyle({
  ...outline,
  color: 'status.error.fg',
  _hover: { bg: 'status.error.bg' },
  _expanded: { bg: 'status.error.bg' },
  // The dark error wash is an opaque grey, so in dark the hover is the secondary's own tint over its fill.
  _dark: { _hover: outline._hover, _expanded: outline._expanded },
})

// The primary of a message composer: with nothing to send it is an empty ringed box, not the grey disabled fill.
const compose = defineStyle({
  ...solid,
  letterSpacing: 'body',
  _disabled: {
    '&:not([data-loading])': { bg: 'transparent', color: 'fg.faint', opacity: '[1]', boxShadow: 'shadow.ring' },
    '&[data-loading]': { opacity: '[1]', cursor: '[progress]' },
  },
})

// A small close button on a floating card: subtle ink, a fill under the pointer. Use at `size='mini'`.
const dismiss = defineStyle({
  bg: 'transparent',
  color: 'fg.subtle',
  _hover: { bg: 'state.hover.bg' },
  _focusVisible: innerRing,
})

// WhatsApp contact button, in the brand's own green.
const whatsapp = defineStyle({
  bg: 'whatsapp.500',
  // White text fails AA on the brand green; black passes at rest and on hover.
  color: 'black',
  _hover: { bg: 'whatsapp.600' },
  transition: '[background-color {durations.moderate} ease-in-out]',
})

// Header call to action: default height, wider padding.
const cta = defineStyle({
  ...controlSize,
  px: '6',
})

const chipHeight = { base: '9', md: '8', lg: '7' } as const

const row = defineStyle({
  h: { base: 'control.tablet', lg: '7' },
  minW: '0',
  px: { base: '3.5', lg: '2.5' },
  gap: '2',
  fontSize: { base: 'item', md: 'md', lg: 'sm' },
  lineHeight: 'moderate',
  _icon: { width: 'icon.sm', height: 'icon.sm' },
})

// The voter scale (docs/ui-guidelines.md, "Voter page"): 52px at every width, 24px sides, 12px corners and the
// 17px label in semibold. The secondary takes 550 and the unavailable look (`off`) a 16px label: compound variants.
const ballot = defineStyle({
  h: 'control.ballot',
  minW: '0',
  px: '6',
  gap: '2',
  borderRadius: 'xl',
  textStyle: 'ballot-button',
  fontWeight: 'semibold',
})

// The voter scale's smaller button, for an action inside a card ("Copia els codis"): 44px, 16px sides, a 15px label
// in 550 with the same 12px corners and a 6px gap to its icon.
const ballotSm = defineStyle({
  h: 'control.touch',
  minW: '0',
  px: '4',
  gap: '1.5',
  borderRadius: 'xl',
  textStyle: 'ballot-hint',
  fontWeight: 'medium-plus',
})

// The voter's language trigger in the top bar: the language's code as a small tag ("CA"), ringed in the strong grey,
// at `size='tag'`. Its hit area still reaches 44px (`touchTarget`).
const langTag = defineStyle({
  ...touchTarget,
  bg: 'transparent',
  color: 'fg.muted',
  borderRadius: 'xs',
  boxShadow: '[0 0 0 {borderWidths.hairline} {colors.border.strong}]',
  _hover: { bg: 'state.hover.bg' },
  _expanded: { bg: 'state.hover.bg' },
})

// The voter's top-bar link ("Surt"): plain text like the board's links, 14px medium in the muted ink, ink on hover, no
// box and no sides, with the focus ring of every button. Used with no `size`: the default size's height, sides and
// text are replaced here. Its hit area still reaches 44px (`touchTarget`).
const topbar = defineStyle({
  ...touchTarget,
  h: 'auto',
  minW: '0',
  px: '0',
  bg: 'transparent',
  color: 'fg.muted',
  textStyle: 'topbar-link',
  _hover: { color: 'fg' },
  _expanded: { color: 'fg' },
})

// The main action of a navigation: as tall as the rows under it, 44px below `lg` and 32px from there, with the rows'
// 15px text and a 15px icon below `lg`.
const navSize = defineStyle({
  ...controlSize,
  h: { base: 'control.touch', md: 'control.touch', lg: '8' },
  // The collapsed sidebar leaves 32px, under the control's minimum width.
  minW: { base: '0', md: '0', lg: '0' },
  textStyle: 'control-tab',
  // Not `_icon`: it ties with the `Icon` recipe's own 16px, and whichever style was inserted last would win.
  '& svg': {
    width: { base: 'icon.chevron', md: 'icon.chevron', lg: '3.5' },
    height: { base: 'icon.chevron', md: 'icon.chevron', lg: '3.5' },
  },
  '&[data-collapsed]': { px: '0' },
})

// A control drawn as a small tag (the language tag): 13px medium on a 22px line with 6px sides, at every width.
const tag = defineStyle({ h: 'auto', minW: '0', px: '1.5', gap: '1', textStyle: 'topbar-lang' })

export const Button = defineRecipe({
  base: baseStyle,
  variants: {
    variant: {
      solid,
      off,
      outline,
      ghost,
      collapse,
      subtle,
      link,
      'link-underline': linkUnderline,
      'text-link': textLink,
      'text-action': textAction,
      'nav-item': navItem,
      'menu-item': menuItem,
      'sheet-row': sheetRow,
      'sheet-close': sheetClose,
      'sheet-item': sheetItem,
      'sheet-identity': sheetIdentity,
      identity,
      account,
      'sheet-back': sheetBack,
      choice,
      more,
      segment,
      chip,
      sort,
      disclosure,
      quiet,
      danger,
      compose,
      dismiss,
      whatsapp,
      'lang-tag': langTag,
      topbar,
    },
    // An open map, so the compound variants below can name Chakra's own sizes. `row` is the small action inside a
    // list row (a question's "Open"): 40px with 14px sides below `lg`, 28px with 10px sides and 13px text from `lg`.
    // `ballot` is the voter scale: see the voter page's section of docs/ui-guidelines.md.
    size: {
      ...sizes,
      cta,
      row,
      nav: navSize,
      ballot,
      'ballot-sm': ballotSm,
      tag,
      aside: asideSize,
      mini: miniSize,
    } as StyleMap,
    // Long labels wrap onto more lines instead of overflowing the button.
    multiline: {
      true: {
        h: 'auto',
        py: '1.5',
        whiteSpace: 'normal',
      },
    },
  },
  // A one-line label keeps the size's height.
  compoundVariants: [
    ...(['2xs', 'xs', 'sm'] as const).map((size) => ({ multiline: true, size, css: { minH: compactHeight } })),
    ...(['md', 'lg', 'xl', '2xl', 'cta'] as const).map((size) => ({
      multiline: true,
      size,
      css: { minH: touchHeight },
    })),
    // The navigation row and the segment keep their own measures next to any size, whose responsive values would
    // otherwise win: every breakpoint is set.
    {
      variant: 'nav-item',
      css: {
        h: { base: 'control.touch', md: 'control.touch', lg: '8' },
        minW: '0',
        px: { base: '2.5', md: '2.5', lg: '2' },
        gap: { base: '3', md: '3', lg: '2.5' },
        textStyle: 'control-tab',
        // Above the `Icon` recipe's specificity, as in `navSize`.
        '& svg': {
          width: { base: 'icon.md', md: 'icon.md', lg: 'icon.sm' },
          height: { base: 'icon.md', md: 'icon.md', lg: 'icon.sm' },
        },
      },
    },
    { variant: 'segment', css: { h: '7', minW: '0' } },
    // A sheet row is 52px with 16px text whatever the size; the close button is a 44px, 15px button.
    {
      variant: 'sheet-row',
      css: {
        h: 'control.row',
        minW: '0',
        px: '1.5',
        gap: '3',
        textStyle: 'control-input',
        _icon: { width: '4.5', height: '4.5' },
      },
    },
    // A sheet row with a second line grows from the row's height. The minimum is repeated at `md` and `lg` because the
    // size's multiline rules come in those media queries and would win over a base-only minimum.
    {
      variant: 'sheet-row',
      multiline: true,
      css: {
        h: 'auto',
        minH: 'control.row',
        md: { minH: 'control.row' },
        lg: { minH: 'control.row' },
        alignItems: 'flex-start',
        py: '2.5',
        textAlign: 'start',
        _icon: { mt: '0.5' },
      },
    },
    { variant: 'sheet-close', css: { h: 'control.touch', minW: '0', textStyle: 'control-touch' } },
    {
      variant: 'sheet-item',
      css: {
        h: 'control.row',
        minW: '0',
        px: '0',
        gap: '3',
        textStyle: 'control-input',
        '& svg': { width: '4', height: '4' },
        '& [data-check]': { width: '4.5', height: '4.5' },
        '&[role=radio]': { h: 'control.choice.touch' },
      },
    },
    // Two lines: as tall as they are, from 60px. `h` and `minH` repeat at `md` and `lg` to beat the size's.
    {
      variant: 'sheet-identity',
      css: {
        h: { base: 'auto', md: 'auto', lg: 'auto' },
        minH: 'control.identity',
        minW: '0',
        px: { base: '0', md: '0', lg: '0' },
        py: '2',
        gap: '3',
        textStyle: 'control-input',
        '& svg': { width: '4.5', height: '4.5' },
      },
    },
    // The bar's button is 40px and as wide as its name, which truncates; the sidebar's is 44px and as wide as the
    // sidebar, 32px and bare once collapsed. Every breakpoint is set, or the size's values would win.
    {
      variant: 'identity',
      css: {
        h: { base: 'control.tablet', md: 'control.tablet', lg: '11' },
        w: { base: 'auto', lg: 'full' },
        minW: '0',
        flexShrink: { base: '1', lg: '0' },
        ps: { base: '1.5', md: '1.5', lg: '2' },
        pe: { base: '2', md: '2', lg: '2' },
        gap: '2.5',
        // Above the `Icon` recipe's specificity, as in `navSize`; the bar's chevron closes up on its name.
        '& > svg': { width: '3.5', height: '3.5', ms: { base: '-1', lg: '0' } },
        '&[data-collapsed]': {
          h: '8',
          ps: '0',
          pe: '0',
          justifyContent: 'center',
          bg: 'transparent',
          boxShadow: '[none]',
        },
      },
    },
    // 44px and round in the bar; in the sidebar 43px (rule, 12px, a 28px avatar, 2px), flush when collapsed. Every
    // breakpoint is set, or the size's values would win.
    {
      variant: 'account',
      css: {
        h: { base: 'control.touch', md: 'control.touch', lg: 'auto' },
        w: { base: 'control.touch', md: 'control.touch', lg: 'full' },
        minW: '0',
        flexShrink: '0',
        justifyContent: { base: 'center', lg: 'flex-start' },
        px: { base: '0', md: '0', lg: '2' },
        pt: { base: '0', lg: '3' },
        pb: { base: '0', lg: '0.5' },
        gap: '2.5',
        borderRadius: { base: 'full', lg: 'none' },
        borderTopWidth: { lg: 'hairline' },
        borderTopColor: 'border.rule',
        textStyle: 'control',
        fontWeight: 'normal',
        '&[data-collapsed]': { px: '0', justifyContent: 'center' },
      },
    },
    {
      variant: 'sheet-back',
      css: {
        h: 'control.touch',
        minW: '0',
        mt: '-2',
        mb: '1',
        ms: '-1.5',
        ps: '1',
        pe: '2.5',
        gap: '1.5',
        borderRadius: 'md',
        textStyle: 'dialog-title',
        letterSpacing: 'body',
        fontWeight: 'semibold',
        '& svg': { width: '4.5', height: '4.5', color: 'fg.subtle' },
      },
    },
    // A size sets its height and sides in media queries that would beat a plain variant value, so these come last.
    {
      variant: 'choice',
      css: {
        h: { base: 'auto', md: 'auto', lg: 'auto' },
        minW: '0',
        px: { base: '4', md: '4', lg: '3.5' },
        py: '3',
        gap: '3',
      },
    },
    // "More": square below `lg` (no sides), a tighter end, gap and chevron from `lg`. The size would reset them.
    {
      variant: 'more',
      css: {
        gap: '1',
        px: { base: '0', lg: '3' },
        pe: { base: '0', lg: '2' },
        _icon: {
          width: { base: 'icon.sm', lg: 'icon.chevron' },
          height: { base: 'icon.sm', lg: 'icon.chevron' },
          color: { lg: 'fg.subtle' },
        },
      },
    },
    // The chip is a smaller control than a button at every width: 36px on a phone, 32px on a tablet, 28px from `lg`.
    { variant: 'chip', css: { h: chipHeight, minW: '0', gap: 'chip', textStyle: 'control-chip' } },
    // 24px with 6px sides, pulled back by them so its text starts where the header's would.
    {
      variant: 'sort',
      css: {
        h: '6',
        minW: '0',
        px: '1.5',
        mx: '-1.5',
        gap: '0.5',
        textStyle: 'xs',
        // The size's responsive font and icon would win at `md` and `lg`, so every breakpoint is set.
        fontSize: { base: 'xs', md: 'xs', lg: 'xs' },
        _icon: { width: { base: '3', md: '3', lg: '3' }, height: { base: '3', md: '3', lg: '3' } },
      },
    },
    // The text action takes no size's sides or text at any width: the size's responsive values come in media queries
    // and would beat the variant's own from `md` and `lg`.
    {
      variant: 'text-action',
      css: {
        px: { base: '0', md: '0', lg: '0' },
        fontSize: { base: '[inherit]', md: '[inherit]', lg: '[inherit]' },
      },
    },
    // The voter scale: a wrapping label keeps the 52px height and centres its lines, and a word longer than the
    // button breaks (`anywhere`, unlike `break-word`, also lets the button shrink below it). The secondary is 550, and
    // the unavailable look stays sunken at every width with a 16px label in 550.
    { multiline: true, size: 'ballot', css: { minH: 'control.ballot', textAlign: 'center', overflowWrap: 'anywhere' } },
    { variant: 'outline', size: 'ballot', css: { fontWeight: 'medium-plus' } },
    {
      variant: 'off',
      size: 'ballot',
      css: { bg: 'bg.emphasized', color: 'fg.muted', textStyle: 'ballot-body', fontWeight: 'medium-plus' },
    },
  ],
})
