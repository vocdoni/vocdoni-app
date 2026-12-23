import { defineSlotRecipe } from '@chakra-ui/react'

// The ring and grid of figures joined in one strip (ui/StatStrip): two to a row on a phone, one row from `md`. The
// figures in it are `Stat` parts. The root's fill shows through a one-hairline gap, so the dividers follow however
// the cells wrap; the cells are opaque for that reason.
export const StatStrip = defineSlotRecipe({
  slots: ['root', 'item'],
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
  },
})
