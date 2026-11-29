import { popoverAnatomy as parts } from '@chakra-ui/react/anatomy'
import { defineSlotRecipe, type SystemStyleObject } from '@chakra-ui/react'

const baseStyle = {
  content: {
    bg: 'surface.raised',
    borderRadius: 'l2',
    boxShadow: 'shadow.raised.popover',
    padding: '1',
    borderColor: 'border',
    _open: {
      animationDuration: 'fast',
      animationTimingFunction: 'ease-out',
      _motionReduce: { animationName: 'fade-in' },
    },
    _closed: {
      animationDuration: 'faster',
      animationTimingFunction: 'ease-out',
      _motionReduce: { animationName: 'fade-out' },
    },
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
})
