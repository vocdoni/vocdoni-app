import { defineSlotRecipe } from '@chakra-ui/react'
import { sliderAnatomy } from '@chakra-ui/react/anatomy'
import { compactHeight } from './button'

// One look, whatever the size: the thin track and the fill of the progress bars, and a thumb ringed in the fill's
// colour. It is as tall as the compact buttons beside it, so all of that height can be pressed.
export const Slider = defineSlotRecipe({
  slots: sliderAnatomy.keys(),
  base: {
    thumb: {
      cursor: '[grab]',
      focusVisibleRing: 'outside',
      focusRingColor: 'colorPalette.focusRing',
      _dragging: { cursor: '[grabbing]' },
      _disabled: { cursor: 'unavailable' },
    },
  },
  variants: {
    size: { sm: {} },
    orientation: { horizontal: { control: { minH: compactHeight } } },
    variant: {
      outline: {
        track: { shadow: '[none]', bg: 'bg.track' },
        // In dark the fill is the palette's text colour, as in the progress bars.
        range: { bg: 'colorPalette.solid', _dark: { bg: 'colorPalette.fg' } },
        thumb: {
          bg: 'bg.panel',
          borderColor: 'colorPalette.solid',
          _dark: { borderColor: 'colorPalette.fg' },
          _disabled: {
            bg: 'bg.panel',
            borderColor: 'border.emphasized',
            _dark: { borderColor: 'border.emphasized' },
          },
        },
      },
    },
  },
  defaultVariants: { size: 'sm' },
})
