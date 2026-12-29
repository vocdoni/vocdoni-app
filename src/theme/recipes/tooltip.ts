import { tooltipAnatomy } from '@chakra-ui/react/anatomy'
import { defineSlotRecipe, defineStyle } from '@chakra-ui/react'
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
  slots: tooltipAnatomy.keys(),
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
      },
    },
  },
})
