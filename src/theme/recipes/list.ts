import { defineSlotRecipe } from '@chakra-ui/react'
import { listAnatomy } from '@chakra-ui/react/anatomy'

export const listSlotRecipe = defineSlotRecipe({
  slots: listAnatomy.keys(),
  base: {
    root: {
      marginBottom: '4',
    },
  },
  variants: {
    variant: {
      marker: {
        root: {
          listStylePosition: 'inside',
        },
      },
      // Bullets hang in the padding, so a wrapped item's lines stay aligned with its first line.
      hanging: {
        root: {
          // Chakra's marker: the bullets come back, the position moves them into the padding
          listStyle: 'revert',
          listStylePosition: 'outside',
          paddingStart: '4',
        },
        item: { _marker: { color: 'fg.subtle' } },
      },
    },
    size: {
      // A short list in a card or dialog: small body text, tight rows.
      compact: {
        root: {
          gap: '1.5',
          textStyle: 'body-sm',
        },
      },
    },
  },
})
