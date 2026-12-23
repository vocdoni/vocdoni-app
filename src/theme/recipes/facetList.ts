import { defineSlotRecipe } from '@chakra-ui/react'

// The pieces of ui/FacetList. The rail itself is a `card` frame, so its layout stays with the caller.
export const FacetList = defineSlotRecipe({
  slots: ['header', 'heading', 'item', 'itemIcon', 'itemLabel', 'itemCount', 'editRow', 'editBox', 'hint'],
  base: {
    // The rule divides sections; the first one sits at the rail's top, so it has none.
    header: {
      display: 'flex',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: '2',
      mt: '1.5',
      px: '2',
      pt: '3',
      pb: '1.5',
      'section:not(:first-of-type) > &': {
        borderTopWidth: 'hairline',
        borderColor: 'border.muted',
      },
    },
    // Never shrinks or breaks a word: the action beside it wraps under it instead.
    heading: {
      flex: '1 0 auto',
      whiteSpace: 'nowrap',
      textStyle: 'eyebrow',
      color: 'fg.subtle',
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
      cursor: 'button',
      textAlign: 'start',
      textStyle: 'control-touch',
      fontWeight: 'medium',
      color: 'fg.muted',
      focusVisibleRing: 'inside',
      _hover: { bg: 'state.hover.bg' },
      '&[aria-pressed=true], &[aria-checked=true], &[aria-current=page]': {
        bg: 'accent.subtle',
        color: 'fg',
        fontWeight: 'medium-plus',
      },
    },
    itemIcon: {
      flexShrink: 0,
      boxSize: 'icon.sm',
      color: 'fg.subtle',
      '& svg': { boxSize: 'full' },
      '&[data-tone=warning]': { color: 'fg.warning' },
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
      '&[data-tone=warning]': { color: 'fg.warning' },
    },
    editRow: {
      display: 'flex',
      alignItems: 'center',
      gap: '1',
      minH: '8',
      ps: '2',
      pe: '1',
      py: '0.5',
      textStyle: 'control-touch',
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
