import { drawerAnatomy as parts } from '@chakra-ui/react/anatomy'
import { defineSlotRecipe } from '@chakra-ui/react'
import { fadeOnReducedMotion } from './reducedMotion'
import { segmentIndicator, segmentTrack } from './segments'
import { grabHandle } from './sheet'
import { touchHeight } from './touchTarget'

// The keyboard's ring on the sheet's own controls, drawn inside them: the body scrolls and would clip it.
const keyRing = {
  outlineWidth: '{borderWidths.focusRing}',
  outlineStyle: '[solid]',
  outlineColor: 'colorPalette.focusRing',
  outlineOffset: '[calc(-1 * {borderWidths.focusRing})]',
} as const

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
          p: '0',
          pb: '2',
          '&[data-head=title]': { pb: '2.5' },
          // Nested, as the others: the plain `pb` above loses to `p`.
          '&[data-head=described]': { pb: '2' },
          // A view's way back stands in the title's place, its own margins around it.
          '&[data-head=back]': { pb: '0' },
          _before: { ...grabHandle, mb: '3' },
        },
        // The name of what the actions act on. The base's `tight` tracking would win over the text style's: restate
        // the sheet's.
        title: { textStyle: 'dialog-title', letterSpacing: 'heading.item', color: 'fg' },
        // `data-segments` is ui/SheetMenu's row of icons to pick one from, `data-links` its foot links.
        body: {
          display: 'flex',
          flexDirection: 'column',
          p: '0',
          overscrollBehavior: 'contain',
          '& [data-segments]': {
            display: 'flex',
            flexShrink: '0',
            alignItems: 'center',
            justifyContent: 'space-between',
            // Zoomed in, the options drop under their label.
            flexWrap: 'wrap',
            minH: 'control.row',
            py: '1',
            borderTopWidth: 'hairline',
            borderTopColor: 'border',
            textStyle: 'control-input',
            fontWeight: 'medium',
          },
          '& [data-track]': segmentTrack,
          '& [data-indicator]': segmentIndicator,
          '& [data-track] [role=radio]': {
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            w: 'control.choice.touch',
            h: '9',
            borderRadius: 'sm',
            color: 'fg.muted',
            cursor: 'button',
            '& svg': { width: '4.5', height: '4.5' },
            _focusVisible: keyRing,
          },
          '& [data-track] [role=radio][aria-checked=true]': { color: 'fg' },
          '& [data-links]': {
            display: 'flex',
            flexWrap: 'wrap',
            columnGap: '4',
            rowGap: '1',
            pt: '3.5',
            pb: '0.5',
            borderTopWidth: 'hairline',
            borderTopColor: 'border',
            fontSize: 'control',
            lineHeight: 'moderate',
            '& a': {
              ...touchHeight,
              color: 'fg.subtle',
              _hover: { textDecoration: 'underline' },
              _focusVisible: keyRing,
            },
          },
        },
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
