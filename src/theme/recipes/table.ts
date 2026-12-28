import { defineSlotRecipe } from '@chakra-ui/react'
import { tableAnatomy } from '@chakra-ui/react/anatomy'

// Rows are told apart by a hairline on top (Chakra's `outline` draws one underneath, which this replaces).
const rowTopRule = {
  '&:not(:last-of-type)': { borderBottomWidth: '[0]' },
  '&:not(:first-of-type)': { borderTopWidth: 'hairline', borderColor: 'border' },
}

export const Table = defineSlotRecipe({
  slots: tableAnatomy.keys(),
  base: {
    caption: {
      p: '4',
    },
    // Quiet headers: small, medium weight, no fill.
    columnHeader: {
      textStyle: 'xs',
      fontWeight: 'medium',
      color: 'fg.subtle',
    },
    // The selected row: accent tint and a 2px line on its left.
    row: {
      _selected: {
        bg: 'accent.subtle',
        boxShadow: '[inset 2px 0 0 {colors.accent.line}]',
      },
      // The form cell of an open row wraps, where the table's scroll area above it is `nowrap`.
      '&[data-current] td[colspan]': { whiteSpace: 'normal' },
      // The values and the name of a row are set here, not with a text style or colour prop: those would beat the
      // state below.
      '& [data-values]': { color: 'fg.muted' },
      '& [data-name]': { fontWeight: 'semibold' },
      // A row listed but not taken (a column left out of an import): its name and values give up their ink, not the
      // badges or the select, so the state never rests on colour alone.
      '&[data-skipped]': {
        color: 'fg.subtle',
        '& [data-values]': { color: 'fg.subtle' },
        '& [data-name]': { fontWeight: 'medium' },
      },
    },
  },
  variants: {
    variant: {
      line: {
        cell: { borderBottomWidth: '[0]' },
        row: rowTopRule,
      },
      outline: {
        header: { bg: 'transparent' },
        row: rowTopRule,
      },
    },
    // Chakra's sizes set the cell padding after the base, so the 10px rows live here.
    size: {
      md: { columnHeader: { py: '2.5' }, cell: { py: '2.5' } },
      lg: { columnHeader: { py: '2.5' }, cell: { py: '2.5' } },
    },
    // Chakra's own `interactive` hover reads the color palette, not the shared state tokens.
    interactive: {
      true: {
        body: {
          '& tr': {
            _hover: {
              bg: 'state.hover.bg',
            },
          },
        },
      },
    },
    // Opt-in: the same hover and selection on rows that are not `interactive`. The header row does not tint.
    rowStates: {
      true: {
        header: {
          '& tr': {
            _hover: {
              bg: 'transparent',
            },
          },
        },
        row: {
          _hover: {
            bg: 'state.hover.bg',
          },
          // The checked rows are tinted; the open row (`data-current`) is marked by its accent rule.
          _selected: {
            bg: 'accent.subtle',
            boxShadow: '[none]',
          },
          _current: {
            bg: 'accent.subtle',
            boxShadow: '[inset {borderWidths.thick} 0 0 {colors.accent.line}]',
          },
        },
      },
    },
  },
})
