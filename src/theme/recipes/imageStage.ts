import { defineSlotRecipe } from '@chakra-ui/react'

// Where an image is moved and zoomed behind a fixed frame (the organiser's `ImageStage`). The place of the frame and of
// the picture goes in their `style`. `data-ready`: there is an image to move. `data-held`: it is being moved.
export const ImageStage = defineSlotRecipe({
  slots: ['root', 'picture', 'frame', 'thirds', 'message'],
  base: {
    root: {
      position: 'relative',
      h: { base: 'stage', md: 'stage.tablet' },
      overflow: 'hidden',
      bg: 'bg.muted',
      borderRadius: 'md',
      userSelect: 'none',
      focusVisibleRing: 'outside',
      focusRingColor: 'colorPalette.focusRing',
      '&[data-ready]': { touchAction: 'none', cursor: '[grab]' },
      '&[data-held]': { cursor: '[grabbing]' },
    },
    picture: { position: 'absolute', maxW: '[none]', pointerEvents: 'none' },
    // Its line and the dimmed surroundings are over a photograph, whatever the colour mode.
    frame: {
      position: 'absolute',
      borderRadius: 'md',
      boxShadow: '[0 0 0 {borderWidths.thick} {colors.scrim.fg}, 0 0 0 100vmax {colors.scrim}]',
      pointerEvents: 'none',
    },
    thirds: {
      position: 'absolute',
      inset: '0',
      opacity: '[0]',
      transition: '[opacity {durations.fast}]',
      '[data-held] &': { opacity: 'opaque' },
      _before: {
        content: '""',
        position: 'absolute',
        insetY: '0',
        insetX: '[calc(100% / 3)]',
        borderXWidth: 'hairline',
        borderColor: 'scrim.fg/60',
      },
      _after: {
        content: '""',
        position: 'absolute',
        insetX: '0',
        insetY: '[calc(100% / 3)]',
        borderYWidth: 'hairline',
        borderColor: 'scrim.fg/60',
      },
    },
    message: {
      position: 'absolute',
      inset: '0',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '3',
      p: '4',
      textAlign: 'center',
      color: 'fg.muted',
    },
  },
})
