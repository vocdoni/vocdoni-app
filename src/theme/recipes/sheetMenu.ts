import { defineSlotRecipe } from '@chakra-ui/react'
import { innerFocusRing } from './focusRing'
import { touchHeight } from './touchTarget'

// Text under or beside a name, on a tablet and from `lg`.
const small = { fontSize: { base: 'xs-plus', lg: 'xs' }, color: 'fg.subtle' } as const

const ruledOff = { borderTopWidth: 'hairline', borderTopColor: 'border' } as const

// The menu holds DOM focus and highlights an item. A segment and a link show no fill, so they draw a ring, only while the
// keys move the highlight (`data-keyboard`, on the menu): a pointer never draws it.
const keyboardHighlight = { '[data-keyboard] &[data-highlighted]': innerFocusRing } as const

/**
 * The parts of ui/SheetMenu that are neither Chakra's menu (recipe `menu`, variants `panel` and `identity`) nor its
 * drawer (recipe `drawer`, variant `sheet`), for the layer the menu is in: a dropdown from `md` or a phone's sheet.
 */
export const SheetMenu = defineSlotRecipe({
  slots: [
    // A title alone, or a name (`title`) over its address (`note`), and what holds a view's way back in a sheet.
    'caption',
    'head',
    'title',
    'note',
    'viewHead',
    'back',
    'group',
    'separator',
    // At a row's end: a value or a chevron, and the chosen row's tick.
    'trailing',
    'check',
    // A picker of one of three icons: its name, and a sunken track of segments under one raised indicator.
    'segments',
    'label',
    'track',
    'indicator',
    'segment',
    // The small links at the foot.
    'links',
    'link',
  ],
  base: {
    title: { truncate: true },
    note: { truncate: true },
    trailing: { ms: 'auto', display: 'flex', alignItems: 'center', gap: '2', fontWeight: 'normal', color: 'fg.subtle' },
    segments: { display: 'flex' },
    track: { position: 'relative', display: 'flex', gap: '0.5', p: 'track', borderRadius: 'md', bg: 'bg.muted' },
    // Slides to the chosen segment (`data-at`), a third of the track each. The segments draw no fill of their own.
    indicator: {
      position: 'absolute',
      top: 'track',
      bottom: 'track',
      insetInlineStart: 'track',
      w: '[calc((100% - 2 * {spacing.track} - 2 * {spacing.0.5}) / 3)]',
      borderRadius: 'sm',
      bg: 'segment.selected',
      boxShadow: 'shadow.ring',
      '&[data-at="1"]': { transform: '[translateX(calc(100% + {spacing.0.5}))]' },
      '&[data-at="2"]': { transform: '[translateX(calc(200% + 2 * {spacing.0.5}))]' },
      // Changing the theme injects `transition: none !important` on everything (`disableTransitionOnChange`).
      transition: '[transform {durations.fast} !important]',
      _motionReduce: { transition: '[none !important]' },
    },
    segment: {
      position: 'relative',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 'sm',
      color: 'fg.muted',
      _checked: { color: 'fg' },
    },
    links: { display: 'flex', flexWrap: 'wrap', borderTopWidth: 'hairline', lineHeight: 'moderate' },
    link: { color: 'fg.subtle' },
  },
  variants: {
    layer: {
      menu: {
        // A caption pads itself, so the group under it drops its top padding.
        caption: { px: '3.5', pt: '2.5', pb: '1', lineHeight: 'moderate', ...small },
        group: { '[data-caption] + &': { pt: '0' } },
        head: {
          display: 'flex',
          flexDirection: 'column',
          px: '3.5',
          py: '2.5',
          lineHeight: 'short',
          fontSize: { base: 'md', lg: 'control' },
        },
        title: { fontWeight: 'semibold' },
        note: small,
        back: {
          ps: '1.5',
          fontWeight: 'semibold',
          '& svg': { width: '3.5', height: '3.5', color: 'fg.subtle' },
        },
        // The tablet board draws no rule under the segments.
        separator: { '[data-segments] + &': { display: { base: 'none', lg: 'block' } } },
        trailing: { fontSize: { base: 'sm', lg: 'xs' }, '& svg': { width: '3.5', height: '3.5' } },
        segments: { flexDirection: 'column', gap: '1.5', pt: '2', px: '2.5', pb: '2.5' },
        label: { px: '1', lineHeight: 'moderate', ...small },
        segment: {
          flex: '1',
          minW: '0',
          h: { base: '8', lg: 'control.segment' },
          cursor: 'menuitem',
          userSelect: 'none',
          outline: '[none]',
          '& svg': { width: { base: '4.5', lg: 'icon.chevron' }, height: { base: '4.5', lg: 'icon.chevron' } },
          ...keyboardHighlight,
        },
        links: {
          columnGap: '3.5',
          rowGap: '0.5',
          px: '3.5',
          pt: '2',
          pb: 'step',
          borderTopColor: 'border.rule',
          fontSize: { base: 'xs-plus', lg: 'xs' },
        },
        link: {
          cursor: 'menuitem',
          userSelect: 'none',
          outline: '[none]',
          _highlighted: { textDecoration: 'underline' },
          ...keyboardHighlight,
        },
      },
      // Its rows are buttons (variants `sheet-item` and `sheet-identity`), each under a rule.
      sheet: {
        caption: { pb: '2.5' },
        head: { pb: '2' },
        // The name and the address are as wide as they are, up to the sheet.
        title: { maxW: 'full' },
        note: { maxW: 'full' },
        // The way back brings its own margins.
        viewHead: { pb: '0' },
        trailing: { textStyle: 'control-touch', '& svg': { width: '4', height: '4' } },
        check: { boxSize: '4.5', ms: 'auto', color: 'fg' },
        segments: {
          flexShrink: '0',
          alignItems: 'center',
          justifyContent: 'space-between',
          // Zoomed in, the options drop under their label.
          flexWrap: 'wrap',
          minH: 'control.row',
          py: '1',
          textStyle: 'control-input',
          fontWeight: 'medium',
          ...ruledOff,
        },
        segment: {
          w: 'control.choice.touch',
          h: '9',
          cursor: 'button',
          '& svg': { width: '4.5', height: '4.5' },
          _focusVisible: innerFocusRing,
        },
        links: { columnGap: '4', rowGap: '1', pt: '3.5', pb: '0.5', fontSize: 'control', ...ruledOff },
        link: { ...touchHeight, _hover: { textDecoration: 'underline' }, _focusVisible: innerFocusRing },
      },
    },
    // The menu's rows: one line, or a tile, a name and a note.
    variant: { panel: {}, identity: {} },
  },
  compoundVariants: [
    { layer: 'menu', variant: 'panel', css: { check: { boxSize: { base: '4.5', lg: '3.5' } } } },
    { layer: 'menu', variant: 'identity', css: { check: { boxSize: { base: '4', lg: '3.5' } } } },
  ],
})
