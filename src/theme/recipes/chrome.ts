import { defineRecipe } from '@chakra-ui/react'

// A bar of the app's frame, the top bar under `lg` and the sidebar from it: the sidebar's fill, with a hairline on the
// edge it shares with the page.
export const ChromeBar = defineRecipe({
  base: {
    bg: 'surface.sidebar',
  },
  variants: {
    edge: {
      bottom: { borderBottom: 'sm', borderBottomColor: 'border' },
      // An inset shadow, not a border, so the line takes no width from the column.
      end: { boxShadow: '[inset calc(-1 * {borderWidths.hairline}) 0 0 {colors.border}]' },
    },
  },
  defaultVariants: { edge: 'bottom' },
})
