import { defineSlotRecipe } from '@chakra-ui/react'

// Figures joined in one ring (ui/StatStrip): two to a row on a phone, one row from `md`. The root's fill shows through
// a one-hairline gap, so the dividers follow however the cells wrap; the cells are opaque for that reason.
export const StatStrip = defineSlotRecipe({
  slots: ['root', 'item', 'value', 'label'],
  base: {
    root: {
      display: 'grid',
      gridTemplateColumns: { base: 'repeat(2, minmax(0, 1fr))', md: '[none]' },
      gridAutoFlow: { base: 'row', md: 'column' },
      gridAutoColumns: { md: 'minmax(0, 1fr)' },
      gap: '[{borderWidths.hairline}]',
      bg: 'border',
      boxShadow: 'shadow.ring',
      borderRadius: 'l3',
      overflow: 'hidden',
    },
    // The figure sits on top, its label under it: the DOM keeps the label first.
    item: {
      position: 'relative',
      minW: '0',
      bg: 'surface.card',
      display: 'flex',
      flexDirection: 'column-reverse',
      justifyContent: 'flex-end',
      gap: '0.5',
      px: '4',
      py: '3',
      '&:last-of-type:nth-of-type(odd)': { gridColumn: { base: 'span 2', md: 'auto' } },
    },
    value: {
      m: '0',
      textStyle: '2xl',
      fontWeight: 'semibold',
      letterSpacing: 'tight',
      fontVariantNumeric: 'tabular-nums',
      color: 'fg',
      '[data-muted] > &': { color: 'fg.subtle' },
    },
    label: {
      m: '0',
      textStyle: 'body-sm',
      color: 'fg.muted',
      overflowWrap: 'anywhere',
    },
  },
})
