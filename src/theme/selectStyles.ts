import type { ChakraStylesConfig } from 'chakra-react-select'

// Reads like the secondary button: the field recipe's 34px panel with a ring, a quiet chevron, a ringed menu and
// 28px options. The control's own look comes from the input recipe, so only what it lacks is set here.
export const selectStyles: ChakraStylesConfig<any, boolean> = {
  control: (base) => ({
    ...base,
    minH: { base: 'control.touch', md: 'control.tablet', lg: 'control.md' },
    textStyle: 'control',
    // The input recipe's steps: 16px on phones (a smaller font makes iOS Safari zoom the page on focus), 14px, 13.5px.
    fontSize: { base: 'lg', md: 'md', lg: 'control' },
  }),
  dropdownIndicator: (base) => ({
    ...base,
    color: 'fg.subtle',
  }),
  menu: (base) => ({
    ...base,
    boxShadow: 'shadow.raised',
    borderWidth: '[0]',
    borderRadius: 'l2',
    overflow: 'hidden',
  }),
  menuList: (base) => ({
    ...base,
    borderWidth: '[0]',
    p: '1',
  }),
  option: (base, state) => ({
    ...base,
    minH: '7',
    py: '0',
    px: '2',
    textStyle: 'control',
    borderRadius: 'l1',
    bg: state.isSelected ? 'state.selected.bg' : state.isFocused ? 'state.hover.bg' : 'transparent',
    color: 'fg',
  }),
  // chakra-react-select spaces the value, the input and the placeholder with raw 2px (0.125rem); the same step from
  // the spacing scale.
  valueContainer: (base) => ({
    ...base,
    paddingY: '0.5',
  }),
  singleValue: (base) => ({
    ...base,
    marginX: '0.5',
  }),
  multiValue: (base) => ({
    ...base,
    margin: '0.5',
  }),
  inputContainer: (base) => ({
    ...base,
    marginX: '0.5',
    paddingY: '0.5',
  }),
  placeholder: (base) => ({
    ...base,
    marginX: '0.5',
    color: 'var(--chakra-colors-input-placeholder)',
  }),
}
