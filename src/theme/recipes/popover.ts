import { popoverAnatomy as parts } from '@chakra-ui/react/anatomy'
import { defineSlotRecipe, type SystemStyleObject } from '@chakra-ui/react'
import { fadeOnReducedMotion } from './reducedMotion'

const baseStyle = {
  content: {
    bg: 'surface.raised',
    borderRadius: 'l2',
    boxShadow: 'shadow.raised.popover',
    padding: '1',
    borderColor: 'border',
    ...fadeOnReducedMotion,
  },
  // Chakra's own padding keys, not `p`: a shorthand would be emitted after the variant's px/pt/pb and zero them.
  header: {
    px: '0',
    pt: '0',
  },
  body: {
    p: '0',
  },
  footer: {
    px: '0',
    pb: '0',
  },
} satisfies Partial<Record<string, SystemStyleObject>>

export const Popover = defineSlotRecipe({
  slots: parts.keys(),
  base: baseStyle,
  variants: {
    variant: {
      // The frame's panel for writing a message (help), anchored beside its row: ui content lays itself out, so the
      // box only sets the size, which shrinks on a short screen.
      compose: {
        content: {
          w: 'flyout',
          h: 'flyout.height',
          p: '0',
          borderRadius: 'panel',
          boxShadow: 'shadow.raised.lifted',
          overflow: 'hidden',
        },
      },
      // A panel of rows: a small subtle title, rows that pad themselves and reach the panel's edge, and footers ruled
      // off from them, each a column (a note, a short form, a closing button at the start).
      panel: {
        header: { px: '2.5', pt: '2', pb: '1.5', textStyle: 'eyebrow', color: 'fg.subtle' },
        body: { display: 'flex', flexDirection: 'column' },
        footer: {
          flexDirection: 'column',
          alignItems: 'stretch',
          gap: '2',
          mt: '1',
          px: '2.5',
          pt: '2.5',
          pb: '2',
          borderTopWidth: 'hairline',
          borderColor: 'border',
          // A footer after another one keeps its rule and drops the gap.
          '& + &': { mt: '0' },
        },
      },
    },
  },
})
