import { defineSlotRecipe, type SystemStyleObject } from '@chakra-ui/react'
import { checkboxAnatomy } from '@chakra-ui/react/anatomy'
import { solidEdge } from './solidEdge'

// 16px with a 1.5px `border.strong` outline; checked it fills with the palette and a contrast tick, edged when the fill
// is too pale for the page. Chakra's
// 20px `md` and 24px `lg` draw the same 16px box, so call sites keep their size prop.
const box: Record<string, SystemStyleObject> = { control: { boxSize: '4', p: '0' }, label: { textStyle: 'control' } }

export const checkbox = defineSlotRecipe({
  slots: checkboxAnatomy.keys(),
  base: {
    label: {
      fontWeight: 'normal',
    },
  },
  variants: {
    // The voter page's consent box: 22px, 4px corners, a 15px label in the muted ink.
    size: {
      sm: box,
      md: box,
      lg: box,
      ballot: {
        root: { color: 'fg.muted' },
        control: { boxSize: 'mark.ballot', p: '0', borderRadius: 'sm', '& svg': { boxSize: '3.5' } },
        label: { textStyle: 'ballot-hint' },
      },
    },
    // Two looks of a checkbox that is not a bare box: a row of a list or panel, and a pill among others that wrap.
    layout: {
      // A checkbox that is a row of a list or panel: full width, a menu row's height and hover. Its label grows, so
      // what follows it (a note) sits at the end.
      row: {
        root: {
          display: 'flex',
          w: 'full',
          minH: { base: 'control.row', md: 'control.tablet', lg: '8' },
          px: '2.5',
          py: '1',
          borderRadius: 'sm',
          cursor: 'button',
          _hover: { bg: 'state.hover.bg' },
          _disabled: { cursor: 'unavailable', _hover: { bg: 'transparent' } },
        },
        label: { flex: '1', minW: '0', fontWeight: 'medium' },
      },
      // A checkbox drawn as a pill among others that wrap (the labels of a member): ringed as a control, tinted with
      // an accent ring while checked. The box stays inside, so its state never rests on colour alone.
      pill: {
        root: {
          h: { base: 'control.touch', md: 'control.tablet', lg: '7' },
          ps: '2',
          pe: '2.5',
          gap: '2',
          borderRadius: 'l2',
          bg: 'surface.control',
          boxShadow: 'shadow.control',
          color: 'fg.muted',
          cursor: 'button',
          _checked: {
            bg: 'accent.subtle',
            boxShadow: '[0 0 0 {borderWidths.hairline} {colors.accent.line}]',
            color: 'fg',
          },
        },
        label: { fontWeight: 'medium' },
      },
    },
    variant: {
      solid: {
        // Chakra's checkmark base paints the control white in every state, so the tick's colour is set for all of them.
        control: {
          borderWidth: 'mark',
          borderColor: 'border.strong',
          bg: 'checkbox.empty',
          color: 'colorPalette.contrast',
          // The fill replaces the outline, so the edge is drawn on the box's outer boundary and the size holds.
          '&:is([data-state=checked], [data-state=indeterminate])': {
            bg: 'colorPalette.solid',
            borderWidth: '[0]',
            boxShadow: solidEdge,
          },
        },
      },
    },
  },
  // The voter's consent box rings like the ballot's marks (conformance pass 2, D-6): the mark shadow on a zero border,
  // as a 1.5px border paints 1px at DPR 1. Checked, the variant's own edge wins.
  compoundVariants: [
    {
      size: 'ballot',
      variant: 'solid',
      css: {
        control: {
          borderWidth: '[0]',
          boxShadow: 'mark.field',
          _highContrast: { borderWidth: 'mark' },
          // The failed consent keeps its ring: the zero border would hide the invalid colour.
          _invalid: { boxShadow: 'shadow.invalid' },
        },
      },
    },
  ],
})
