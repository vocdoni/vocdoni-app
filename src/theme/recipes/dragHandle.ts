import { defineRecipe } from '@chakra-ui/react'
import { compactHeight, overMedia } from './button'

// Styles of ui/DragHandle. It sets `data-dragging` while the item is held, which swaps the cursor.
export const dragHandle = defineRecipe({
  base: {
    color: 'fg.subtle',
    cursor: '[grab]',
    _hover: {
      color: 'fg.muted',
    },
    _dragging: {
      cursor: '[grabbing]',
    },
  },
  variants: {
    // Where it sits: beside the content, top-aligned or centred, or over the corner of a grid card.
    placement: {
      start: {
        display: 'flex',
        alignItems: 'flex-start',
        pt: '2',
      },
      center: {
        display: 'flex',
        alignItems: 'center',
      },
      // On a picture, 8px from its edges, so it is the same box as the card's other controls there (button `over-media`).
      corner: {
        ...overMedia,
        color: 'fg.muted',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        w: compactHeight,
        h: compactHeight,
        borderRadius: 'l2',
        position: 'absolute',
        top: '4',
        left: '4',
        zIndex: 'contents',
      },
    },
  },
})
