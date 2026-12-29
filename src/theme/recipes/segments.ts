import type { SystemStyleObject } from '@chakra-ui/react'

// ui/SheetMenu's picker of one of three icons: a sunken track of equal segments and one raised `data-indicator` that
// slides to the chosen one (`data-at`). The segments draw no fill of their own.
export const segmentTrack = {
  position: 'relative',
  display: 'flex',
  gap: '0.5',
  p: 'track',
  borderRadius: 'md',
  bg: 'bg.muted',
} satisfies SystemStyleObject

export const segmentIndicator = {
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
} satisfies SystemStyleObject
