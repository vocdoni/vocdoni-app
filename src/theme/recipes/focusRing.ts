import { defineStyle } from '@chakra-ui/react'

// A focus ring is an outline of the palette's ring colour, offset 1px from the control.
export const focusRing = defineStyle({
  // `outlineWidth` has no token category in Chakra: a bare 'focusRing' is dropped, so it is a reference.
  outlineWidth: '{borderWidths.focusRing}',
  outlineStyle: '[solid]',
  outlineColor: 'colorPalette.focusRing',
  outlineOffset: '[1px]',
})

// What draws it inside a control that has no room around it, or that scrolls out of a box that would clip it.
export const innerRing = { outlineOffset: '[calc(-1 * {borderWidths.focusRing})]' } as const

export const innerFocusRing = defineStyle({ ...focusRing, ...innerRing })
