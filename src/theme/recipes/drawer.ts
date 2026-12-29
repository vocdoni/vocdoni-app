import { drawerAnatomy as parts } from '@chakra-ui/react/anatomy'
import { defineSlotRecipe } from '@chakra-ui/react'
import { fadeOnReducedMotion } from './reducedMotion'

export const Drawer = defineSlotRecipe({
  slots: parts.keys(),
  base: {
    backdrop: {
      bg: 'scrim.strong',
    },
    content: {
      boxShadow: 'shadow.overlay',
      ...fadeOnReducedMotion,
    },
    title: {
      textStyle: 'xl',
      fontWeight: 'semibold',
      letterSpacing: 'tight',
    },
  },
  // `sidebar` is the dashboard's navigation below `lg`; `panel` paints like a dialog: a side panel; `sheet` is a bottom
  // sheet.
  variants: {
    variant: {
      // Use with `placement='start'`; its width is the guide's drawer, whatever the size, with a hairline on its end
      // edge and the lighter dim. The content is a column of its own, so it uses no header or body.
      sidebar: {
        backdrop: { bg: 'scrim.sheet' },
        content: {
          bg: 'surface.overlay.drawer',
          maxW: 'dashboard.drawer',
          boxShadow: 'shadow.ring',
          px: '2.5',
          pt: '1',
          pb: '3.5',
        },
      },
      // A bottom sheet (ui/ResponsiveMenu on a phone), as the boards draw it: rounded on top, a grab handle, the
      // title, then the rows (button `sheet-row`, each under a rule) and the close button
      // (`sheet-close`); clear of the home indicator. Use with `placement='bottom'`.
      sheet: {
        backdrop: { bg: 'scrim.sheet' },
        content: {
          bg: 'surface.overlay',
          borderTopRadius: 'xl',
          px: '4',
          pt: '2',
          pb: '[calc({spacing.6} + env(safe-area-inset-bottom))]',
        },
        header: {
          flexDirection: 'column',
          alignItems: 'flex-start',
          gap: '0',
          p: '0',
          pb: '2',
          '&[data-head=title]': { pb: '2.5' },
          _before: {
            content: '""',
            alignSelf: 'center',
            w: '9',
            h: '1',
            mb: '3',
            borderRadius: 'bar',
            bg: 'bg.track',
          },
        },
        // The name of what the actions act on. The base's `tight` tracking would win over the text style's: restate
        // the sheet's.
        title: { textStyle: 'dialog-title', letterSpacing: 'heading.item', color: 'fg' },
        body: { display: 'flex', flexDirection: 'column', p: '0' },
        // ui/SheetMenu's head: 10px under a title alone, 8px under an address that follows it.
        description: { textStyle: 'body', color: 'fg.subtle' },
      },
      // The header stacks the title over its description; the end padding keeps both clear of the close button.
      panel: {
        content: { bg: 'surface.overlay' },
        header: { flexDirection: 'column', alignItems: 'flex-start', pe: '12' },
        description: { textStyle: 'body-sm', color: 'fg.muted' },
        // The actions stay pinned under the body, ruled off from it.
        footer: { borderTopWidth: 'hairline', borderColor: 'border', pt: '4' },
      },
    },
  },
  defaultVariants: { variant: 'panel' },
})
