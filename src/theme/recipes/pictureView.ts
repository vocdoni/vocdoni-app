import { defineSlotRecipe } from '@chakra-ui/react'

// A whole picture to look at, in the room its container leaves (`Dialog` size `picture`). The picture's own size goes
// in its `style`. `data-enlarged` lets the area scroll, inside the frame, so an enlarged picture moves nothing around it.
export const PictureView = defineSlotRecipe({
  slots: ['root', 'area', 'picture', 'message', 'action'],
  base: {
    root: {
      position: 'relative',
      flex: '1',
      minH: '48',
      bg: 'bg.muted',
      borderRadius: 'md',
      overflow: 'hidden',
    },
    area: {
      position: 'absolute',
      inset: '0',
      display: 'flex',
      overflow: 'hidden',
      borderRadius: 'md',
      userSelect: 'none',
      '&[data-enlarged]': { overflow: 'auto' },
      // Drawn inside, as the frame cuts what is out of it.
      _focusVisible: {
        outlineWidth: '{borderWidths.focusRing}',
        outlineStyle: 'solid',
        outlineColor: 'colorPalette.focusRing',
        outlineOffset: '[calc({borderWidths.focusRing} * -1)]',
      },
    },
    picture: { flexShrink: '0', maxW: '[none]', m: 'auto' },
    message: { m: 'auto', p: '4', textAlign: 'center', color: 'fg.muted' },
    action: { position: 'absolute', bottom: '2', right: '2' },
  },
})
