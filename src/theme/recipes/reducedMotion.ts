import type { SystemStyleObject } from '@chakra-ui/react'

// Whoever asks their system for less motion gets overlays that fade in place, with no slide or scale.
// `!important` because Chakra sets the menu's slide per placement, with a more specific selector.
export const fadeOnReducedMotion = {
  _open: { _motionReduce: { animationName: 'fade-in !important' } },
  _closed: { _motionReduce: { animationName: 'fade-out !important' } },
} satisfies SystemStyleObject
