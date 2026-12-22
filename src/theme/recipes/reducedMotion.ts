import type { SystemStyleObject } from '@chakra-ui/react'

// Whoever asks their system for less motion gets overlays that fade in place, with no slide or scale.
export const fadeOnReducedMotion = {
  _open: { _motionReduce: { animationName: 'fade-in' } },
  _closed: { _motionReduce: { animationName: 'fade-out' } },
} satisfies SystemStyleObject
