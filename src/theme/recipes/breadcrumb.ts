import { defineSlotRecipe } from '@chakra-ui/react'

// The trail over a page title (ui/Breadcrumb): one line, 14px on a phone and 13px from `lg`. Each link is a touch
// target below `lg` (44px, 40px on a tablet) and a 24px line from there; the current crumb gives way first.
export const Breadcrumb = defineSlotRecipe({
  slots: ['root', 'list', 'item', 'link', 'label', 'current', 'separator'],
  base: {
    root: { display: 'block', minW: '0' },
    list: {
      display: 'flex',
      alignItems: 'center',
      gap: '1.5',
      minW: '0',
      m: '0',
      p: '0',
      listStyleType: 'none',
      textStyle: { base: 'body', lg: 'body-sm' },
    },
    item: {
      display: 'flex',
      alignItems: 'center',
      gap: { base: '1.5', lg: '1' },
      minW: '0',
      flex: '0 1 auto',
      '&[data-current]': { flex: '1 1 0', minW: '16' },
    },
    link: {
      display: 'inline-flex',
      alignItems: 'center',
      gap: { base: '1.5', lg: '1' },
      minW: '0',
      minH: { base: 'control.touch', md: 'control.tablet', lg: '6' },
      color: 'fg.muted',
      fontWeight: 'medium',
      borderRadius: 'sm',
      textDecoration: 'none',
      focusVisibleRing: 'outside',
      focusRingColor: 'colorPalette.focusRing',
      _hover: { color: 'fg' },
      _active: { color: 'fg' },
      _icon: { flexShrink: 0, boxSize: { base: 'icon.sm', lg: 'icon.xs' } },
    },
    label: {
      minW: '0',
      truncate: true,
    },
    current: {
      minW: '0',
      truncate: true,
      color: 'fg.subtle',
      fontWeight: 'normal',
    },
    separator: {
      flexShrink: 0,
      color: 'fg.faint',
    },
  },
})
