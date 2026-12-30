import { tooltipAnatomy } from '@chakra-ui/react/anatomy'
import { defineSlotRecipe, defineStyle } from '@chakra-ui/react'
import { innerFocusRing } from './focusRing'
import { fadeOnReducedMotion } from './reducedMotion'

// Chakra's inverted tooltip (`bg.inverted` on `fg.inverted`, `xs` text), kept flat: no ring, no shadow.
const baseStyle = defineStyle({
  boxShadow: '[none]',
  borderRadius: 'sm',
  px: '2',
  py: '1',
  // In dark the tooltip sits on the raised grey with a ring, like a menu, instead of a light inverted box. The
  // arrow paints `--tooltip-bg`, so the grey goes there, not on `bg`, or the arrow keeps the light inverted colour.
  _dark: { '--tooltip-bg': 'colors.surface.raised', color: 'fg', boxShadow: 'shadow.control' },
  ...fadeOnReducedMotion,
})

export const Tooltip = defineSlotRecipe({
  // The last four are what a `callout` holds: a card that is one button (`action`) of a title and a line, and its close.
  slots: [...tooltipAnatomy.keys(), 'action', 'title', 'description', 'dismiss'],
  base: {
    content: baseStyle,
  },
  variants: {
    variant: {
      // A card held beside its anchor with an arrow towards it (the help nudge): raised like a menu, not inverted.
      // Under the modal layer, so a dialog covers it.
      callout: {
        content: {
          '--tooltip-bg': 'colors.surface.raised',
          w: 'flyout.note',
          maxW: 'flyout.note',
          p: '0',
          borderRadius: 'note',
          color: 'fg',
          fontSize: 'control',
          fontWeight: 'normal',
          lineHeight: '[1.4]',
          boxShadow: 'shadow.raised.lifted',
          zIndex: 'overlay',
          overflow: 'visible',
          _dark: { boxShadow: 'shadow.raised.lifted' },
          _open: {
            animationName: 'enter-from-start',
            animationDuration: '[calc({durations.moderate} * 1.2)]',
            animationTimingFunction: 'ease-out',
          },
        },
        arrow: { '--arrow-size': 'calc({sizes.dot} + {sizes.0.5})' },
        arrowTip: { borderColor: 'border.emphasized', borderTopWidth: 'hairline', borderStartWidth: 'hairline' },
        action: {
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-start',
          gap: '0.5',
          w: 'full',
          px: '3',
          py: '2.5',
          borderRadius: 'note',
          textAlign: 'start',
          letterSpacing: 'body',
          cursor: 'button',
          _focusVisible: innerFocusRing,
        },
        // Clear of the close button.
        title: { pe: '6', fontSize: 'control', fontWeight: 'semibold' },
        description: { fontSize: 'sm', color: 'fg.muted', textWrap: 'pretty' },
        dismiss: { position: 'absolute', top: '1.5', insetEnd: '1.5', display: 'flex' },
      },
    },
  },
})
