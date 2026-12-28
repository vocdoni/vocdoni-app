import { defineSlotRecipe, type SystemStyleObject } from '@chakra-ui/react'
import { numberInputAnatomy } from '@chakra-ui/react/anatomy'
import { input } from './form'

const trigger: SystemStyleObject = {
  // The field's own corner, so the hover fill follows it.
  '--stepper-radius': 'radii.l2',
  _hover: { bg: 'state.hover.bg', color: 'state.hover.fg' },
  _active: { bg: 'state.pressed.bg', color: 'state.pressed.fg' },
}

// A number input is a field: every look and size is the input recipe's own, so the two cannot drift apart. The steppers
// fill the field's height, as its ring is drawn outside the box and there is no border to clear.
export const NumberInput = defineSlotRecipe({
  slots: numberInputAnatomy.keys(),
  base: {
    input: input.base,
    control: { m: '0', h: 'full' },
    incrementTrigger: trigger,
    decrementTrigger: trigger,
  },
  variants: {
    variant: { outline: { input: input.variants?.variant.outline } },
    size: {
      sm: { input: input.variants?.size.sm },
      md: { input: input.variants?.size.md },
    },
  },
})
