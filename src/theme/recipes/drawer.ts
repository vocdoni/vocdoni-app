import { drawerAnatomy as parts } from '@chakra-ui/react/anatomy'
import { defineSlotRecipe } from '@chakra-ui/react'
import { fadeOnReducedMotion } from './reducedMotion'
import { grabHandle } from './sheet'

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
          pb: '[calc({spacing.3.5} + env(safe-area-inset-bottom))]',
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
          // A long one leaves some of the page to tap, and scrolls inside.
          maxH: '[calc(100dvh - {spacing.12})]',
          px: '4',
          pt: '2',
          pb: '[calc({spacing.6} + env(safe-area-inset-bottom))]',
        },
        header: {
          flexDirection: 'column',
          alignItems: 'flex-start',
          gap: '0',
          // Its three sides, not `p`: a shorthand would win over the padding that ui/SheetMenu sets under its titles.
          px: '0',
          pt: '0',
          pb: '0',
          _before: { ...grabHandle, mb: '3' },
        },
        // The name of what the actions act on. The base's `tight` tracking would win over the text style's: restate
        // the sheet's.
        title: { textStyle: 'dialog-title', letterSpacing: 'heading.item', color: 'fg' },
        body: { display: 'flex', flexDirection: 'column', p: '0', overscrollBehavior: 'contain' },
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
