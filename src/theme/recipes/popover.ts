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
  header: {
    p: '0',
  },
  body: {
    p: '0',
  },
  footer: {
    p: '0',
  },
} satisfies Partial<Record<string, SystemStyleObject>>

export const Popover = defineSlotRecipe({
  slots: parts.keys(),
  base: baseStyle,
  variants: {
    variant: {
      // A panel of rows: a small subtle title, rows inset from the edge, and a footer with room for its button, at the end.
      panel: {
        header: { px: '2.5', py: '2', textStyle: 'caption', color: 'fg.subtle' },
        body: { px: '2.5', py: '1.5' },
        footer: { px: '2.5', py: '2.5', justifyContent: 'flex-end' },
      },
    },
  },
})
