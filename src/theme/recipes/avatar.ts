import { defineSlotRecipe, type SystemStyleObject } from '@chakra-ui/react'
import { avatarAnatomy } from '@chakra-ui/react/anatomy'
import { figureMark } from './figureMark'

// A person is a white disc with a control ring and ink initials. Chakra's three variants each paint their own
// fill and colour, so all of them restate the one look; sizes keep Chakra's names and dimensions.
const disc = {
  root: {
    bg: 'surface.control',
    color: 'fg',
    boxShadow: 'shadow.control',
    borderWidth: '[0]',
  },
} satisfies Partial<Record<string, SystemStyleObject>>

export const Avatar = defineSlotRecipe({
  slots: avatarAnatomy.keys(),
  base: {
    // The initials are capitals with no descender, so they centre by their ink (figureMark).
    fallback: { fontWeight: 'semibold', ...figureMark },
  },
  variants: {
    variant: {
      solid: disc,
      subtle: disc,
      outline: disc,
      // An organization without a logo: its initial on a square of ink. A logo covers the fallback, so only the
      // fallback is filled and dark artwork never lands on ink.
      tile: {
        fallback: {
          w: 'full',
          h: 'full',
          // Fills the tile, so it centres its own initial; a block still, which `figureMark`'s trim needs.
          alignContent: 'center',
          textAlign: 'center',
          borderRadius: 'sm',
          bg: 'fg',
          color: 'fg.inverted',
          textStyle: 'body-sm',
        },
      },
    },
  },
  // A compound variant, so no `size` or `shape` can draw the tile at another measure.
  compoundVariants: [
    { variant: 'tile', css: { root: { '--avatar-size': 'sizes.tile', bg: 'transparent', borderRadius: 'sm' } } },
  ],
})
