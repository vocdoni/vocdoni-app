import { popoverAnatomy as parts } from '@chakra-ui/react/anatomy'
import { defineSlotRecipe, type SystemStyleObject } from '@chakra-ui/react'

const baseStyle = {
  content: {
    bg: 'surface.raised',
    borderRadius: 'l2',
    boxShadow: 'shadow.raised.popover',
    padding: '1',
    borderColor: 'border',
  },
  // Chakra's own keys, not `p`: its padding of the side and the edge a variant sets is emitted after a shorthand and
  // would win, so the variant's values override these in place.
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
