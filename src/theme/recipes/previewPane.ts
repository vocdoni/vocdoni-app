import { defineRecipe } from '@chakra-ui/react'

// The side of a dialog that shows what voters will see: an inset surface, set off by a hairline on the side next to the
// controls (on top below md, where it stacks under them). Its content and the dialog grid stay with the caller.
export const PreviewPane = defineRecipe({
  base: {
    px: '6',
    pt: { base: '3', md: '5' },
    pb: { base: '4', md: '6' },
    bg: 'surface.inset',
    borderColor: 'border',
    borderStartWidth: { md: 'hairline' },
    borderTopWidth: { base: 'hairline', md: '[0]' },
  },
})
