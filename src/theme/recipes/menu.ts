import { menuAnatomy } from '@chakra-ui/react/anatomy'
import { defineSlotRecipe, type SystemStyleObject } from '@chakra-ui/react'
import { fadeOnReducedMotion } from './reducedMotion'
import { segmentIndicator, segmentTrack } from './segments'

const baseStyle = {
  content: {
    p: '1',
    borderRadius: 'l2',
    boxShadow: 'shadow.raised',
    bg: 'surface.raised',
    ...fadeOnReducedMotion,
  },
  item: {
    bg: 'surface.raised',
    _selected: {
      bg: 'state.selected.bg',
      color: 'state.selected.fg',
    },
  },

  separator: {
    m: '0',
  },
} satisfies Partial<Record<string, SystemStyleObject>>

// Items are rows with a control label, 52px on a phone, 40px on a tablet and 32px from `lg`, with 16px, 14px and
// 13.5px text (`control-input`); Chakra's sizes set their padding and text after the base.
const item = {
  textStyle: 'control-input',
  py: '1',
  minH: { base: 'control.row', md: 'control.tablet', lg: '8' },
} as const

// Highlight under the pointer or the keyboard (Ark menu items are highlighted, never focused).
const highlight = { _highlighted: { bg: 'state.hover.bg', color: 'state.hover.fg' } } as const

// ui/SheetMenu's dropdown, on a tablet and from `lg`: rows in padded groups, the groups ruled apart. `data-head` is
// its head (a caption, or a name over an address), `data-trailing` a row's value at its end, `data-check` its tick.
const navigationContent = {
  p: '0',
  borderRadius: 'md',
  boxShadow: 'shadow.raised.lifted',
  // Its scroll stops at its end, not on the page, which would take the top bar and the menu away. Set here, as only a
  // scroll container keeps it.
  overflowY: 'auto',
  overscrollBehavior: 'contain',
  // The head pads itself, so the group under a caption drops its top padding.
  '& [data-head]': { px: '3.5', py: '2.5', lineHeight: 'short' },
  '& [data-head=caption]': {
    pb: '1',
    lineHeight: 'moderate',
    fontSize: { base: 'xs-plus', lg: 'xs' },
    color: 'fg.subtle',
  },
  '& [data-head=who]': { display: 'flex', flexDirection: 'column', fontSize: { base: 'md', lg: 'control' } },
  '& [data-head=who] > :first-child': { fontWeight: 'semibold' },
  '& [data-head=who] > :last-child:not(:first-child)': {
    fontSize: { base: 'xs-plus', lg: 'xs' },
    color: 'fg.subtle',
  },
  '& [data-head=caption] + [data-part=item-group]': { pt: '0' },
} as const

const navigationItem = {
  gap: '2',
  px: '2.5',
  py: '0',
  borderRadius: 'sm',
  color: 'fg',
  fontWeight: 'medium',
  // Chakra indents a radio item for a tick at its start; ours is at the end, in the row's flow.
  '&[data-type]': { ps: '2.5' },
  _highlighted: { bg: 'state.hover.bg' },
} as const

// Only while the keys move the highlight (`data-keyboard`): the menu holds DOM focus, so the two below, which have no
// hover fill, would not otherwise show where the keyboard is. A pointer never draws it.
const highlightRing = {
  outlineWidth: '{borderWidths.focusRing}',
  outlineStyle: '[solid]',
  outlineColor: 'colorPalette.focusRing',
  outlineOffset: '[calc(-1 * {borderWidths.focusRing})]',
} as const

// `data-segments` is a picker of one of a few icons: a caption over a sunken track of equal segments.
const segments = {
  '& [data-segments]': { display: 'flex', flexDirection: 'column', gap: '1.5', pt: '2', px: '2.5', pb: '2.5' },
  // The tablet board draws no rule under it.
  '& [data-segments] + [data-part=separator]': { display: { base: 'none', lg: 'block' } },
  '& [data-caption]': {
    px: '1',
    lineHeight: 'moderate',
    fontSize: { base: 'xs-plus', lg: 'xs' },
    color: 'fg.subtle',
  },
  '& [data-track]': segmentTrack,
  '& [data-indicator]': segmentIndicator,
  '& [data-track] [role=menuitemradio]': {
    position: 'relative',
    flex: '1',
    minW: '0',
    minH: '0',
    h: { base: '8', lg: 'control.segment' },
    justifyContent: 'center',
    p: '0',
    borderRadius: 'sm',
    bg: 'transparent',
    color: 'fg.muted',
    '& svg': { width: { base: '4.5', lg: 'icon.chevron' }, height: { base: '4.5', lg: 'icon.chevron' } },
  },
  '& [data-track] [role=menuitemradio][data-state=checked]': { color: 'fg' },
  '&[data-keyboard] [data-track] [data-highlighted]': highlightRing,
} as const

// `data-links` is a menu's foot: small links, items of the menu so the arrow keys reach them.
const footLinks = {
  '& [data-links]': {
    display: 'flex',
    flexWrap: 'wrap',
    columnGap: '3.5',
    rowGap: '0.5',
    px: '3.5',
    pt: '2',
    pb: 'step',
    borderTopWidth: 'hairline',
    borderTopColor: 'border.rule',
    lineHeight: 'moderate',
    fontSize: { base: 'xs-plus', lg: 'xs' },
  },
  '& [data-links] [data-part=item]': {
    w: 'auto',
    minH: '0',
    h: 'auto',
    p: '0',
    borderRadius: 'none',
    bg: 'transparent',
    color: 'fg.subtle',
    fontSize: '[inherit]',
    lineHeight: '[inherit]',
    fontWeight: 'normal',
    '&[data-highlighted]': { textDecoration: 'underline' },
  },
  '&[data-keyboard] [data-links] [data-highlighted]': highlightRing,
} as const

const navigationIndicator = {
  position: 'static',
  transform: 'none',
  display: 'flex',
  ms: 'auto',
  '&[hidden]': { display: 'none' },
} as const

export const Menu = defineSlotRecipe({
  slots: menuAnatomy.keys(),
  base: baseStyle,
  variants: {
    size: {
      sm: { item },
      md: { item },
    },
    variant: {
      // Chakra's default variant: items are highlighted (pointer or keyboard), never focused.
      subtle: {
        item: {
          ...highlight,
          // After `_highlighted`, so a selected item keeps its fill under the pointer.
          _selected: {
            bg: 'state.selected.bg',
            color: 'state.selected.fg',
          },
        },
      },
      // A list of actions (ui/ResponsiveMenu's dropdown, from `md`): see the compound variant below.
      actions: {
        item: {
          _highlighted: { bg: 'state.hover.bg' },
        },
      },
      // ui/SheetMenu's dropdowns: see the compound variants below.
      panel: {},
      identity: {},
    },
  },
  // The action menu, after the sizes so it keeps its own rows: as wide as its longest item (owner ruling, the boards'
  // fixed widths left empty space), every item with its icon. 40px rows on a tablet; from `lg` 34px rows, a halo
  // around its ring and a rule before the destructive items. A destructive item (`data-danger`) is in danger colour.
  compoundVariants: [
    // A panel of one-line rows: 40px and 14px on a tablet, 32px and 13.5px from `lg`; a picked-from list is denser.
    {
      variant: 'panel',
      css: {
        content: {
          ...navigationContent,
          ...segments,
          ...footLinks,
          w: { base: 'dropdown.panel.tablet', lg: 'dropdown.panel' },
          // The row that goes back from a view.
          '& [data-back]': {
            ps: '1.5',
            fontWeight: 'semibold',
            '& svg': { width: '3.5', height: '3.5', color: 'fg.subtle' },
          },
        },
        itemGroup: { p: '1' },
        separator: { h: '0', bg: 'transparent', borderTopWidth: 'hairline', borderTopColor: 'border.rule' },
        itemIndicator: navigationIndicator,
        item: {
          ...navigationItem,
          minH: '0',
          h: { base: 'control.tablet', lg: '8' },
          textStyle: 'control-touch',
          '&[role=menuitemradio]': { h: { base: '9', lg: 'control.choice' } },
          // The tablet board keeps the chosen row's weight.
          '&[role=menuitemradio][data-state=checked]': { fontWeight: { base: 'medium', lg: 'semibold' } },
          '& [data-check]': { width: { base: '4.5', lg: '3.5' }, height: { base: '4.5', lg: '3.5' } },
          '& [data-trailing]': {
            ms: 'auto',
            display: 'flex',
            alignItems: 'center',
            gap: '2',
            fontSize: { base: 'sm', lg: 'xs' },
            fontWeight: 'normal',
            color: 'fg.subtle',
            '& svg': { width: '3.5', height: '3.5' },
          },
        },
      },
    },
    // A picker of identities: rows of a tile, a name and a note, 48px on a tablet and 44px from `lg`; an action
    // among them (no note) is 48px and 36px.
    {
      variant: 'identity',
      css: {
        content: { ...navigationContent, w: { base: 'dropdown.identity.tablet', lg: 'dropdown.identity' } },
        itemGroup: { p: '1' },
        separator: { h: '0', bg: 'transparent', borderTopWidth: 'hairline', borderTopColor: 'border.rule' },
        itemIndicator: navigationIndicator,
        item: {
          ...navigationItem,
          gap: '2.5',
          h: 'auto',
          minH: { base: '12', lg: '11' },
          py: '1.5',
          '&[data-type]': { ps: '2.5' },
          // A name is semibold on a tablet and, from `lg`, only the chosen one; an action stays medium.
          fontWeight: { base: 'semibold', lg: 'medium' },
          '&[data-state=checked]': { fontWeight: 'semibold' },
          '&[role=menuitem]': {
            fontWeight: 'medium',
            minH: { base: '12', lg: '9' },
            py: { base: '1.5', lg: '0' },
          },
          '& [data-check]': { width: { base: '4', lg: '3.5' }, height: { base: '4', lg: '3.5' } },
        },
      },
    },
    {
      variant: 'actions',
      css: {
        content: {
          w: 'auto',
          minW: '36',
          p: '1',
          borderRadius: 'md',
          boxShadow: { base: 'shadow.raised', lg: 'shadow.raised.halo' },
        },
        item: {
          minH: '0',
          h: { base: 'control.tablet', lg: 'control.md' },
          py: '0',
          ps: '2.5',
          pe: '4',
          gap: { base: '3', lg: '2' },
          borderRadius: 'sm',
          fontWeight: 'medium',
          color: 'fg',
          _icon: { boxSize: { base: '4.5', lg: '4' }, color: 'fg.subtle' },
          '&[data-danger]': { color: 'danger.action', _icon: { color: 'danger.action' } },
          // An item with a second line (`ResponsiveMenuItem.description`): as tall as its two lines, its icon on the first.
          '&[data-described]': { h: 'auto', py: '2', alignItems: 'flex-start', _icon: { mt: '0.5' } },
        },
        separator: {
          display: { base: 'none', lg: 'block' },
          h: '0',
          // 4px above and below, out to the menu's edges. As `m`: Chakra emits the base's `m: 0` after any longhand.
          m: '[{spacing.1} calc({spacing.1} * -1)]',
          bg: 'transparent',
          borderTopWidth: 'hairline',
          borderTopColor: 'border',
        },
      },
    },
  ],
})
