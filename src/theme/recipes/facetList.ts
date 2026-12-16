import { defineSlotRecipe } from '@chakra-ui/react'

// The pieces of ui/FacetList. The rail itself is a `card` frame, so its layout stays with the caller.
export const FacetList = defineSlotRecipe({
  slots: ['header', 'heading', 'item', 'itemLabel', 'itemCount', 'editRow', 'editBox', 'hint'],
  base: {
    // The rule divides sections; the first one sits at the rail's top, so it has none.
    header: {
      display: 'flex',
      alignItems: 'center',
      gap: '2',
      px: '2',
      pt: '3',
      pb: '1.5',
      'section:not(:first-child) > &': {
        borderTopWidth: 'hairline',
        borderColor: 'border.muted',
      },
    },
    heading: {
      flex: '1',
      minW: '0',
      textStyle: 'eyebrow',
      color: 'fg.muted',
    },
    item: {
      display: 'flex',
      alignItems: 'center',
      gap: '2',
      w: 'full',
      minH: { base: 'control.row', md: 'control.tablet', lg: '8' },
      px: '2',
      py: '1',
      borderRadius: 'sm',
      bg: 'transparent',
      textAlign: 'start',
      textStyle: 'control',
      fontWeight: 'medium',
      color: 'fg.muted',
      _hover: { bg: 'state.hover.bg' },
      '&[aria-pressed=true], &[aria-checked=true]': {
        bg: 'accent.subtle',
        color: 'fg',
        fontWeight: 'semibold',
      },
    },
    itemLabel: {
      flex: '1',
      minW: '0',
      truncate: true,
    },
    itemCount: {
      flexShrink: 0,
      textStyle: 'figure',
      color: 'fg.subtle',
    },
    editRow: {
      display: 'flex',
      alignItems: 'center',
      gap: '1',
      minH: '8',
      ps: '2',
      pe: '1',
      py: '0.5',
      textStyle: 'control',
      fontWeight: 'medium',
      color: 'fg',
    },
    editBox: {
      p: '2',
      my: '0.5',
      borderRadius: 'md',
      bg: 'surface.sunken',
      boxShadow: 'shadow.ring',
    },
    hint: {
      px: '2',
      pb: '1.5',
      textStyle: 'caption',
      color: 'fg.subtle',
    },
  },
})
