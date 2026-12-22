import { describe, expect, it } from 'vitest'
import { system } from '../system'

// The declarations a slot gets from the recipe layer.
const layer = (styles: unknown) => (styles as Record<string, Record<string, unknown>>)['@layer recipes']

describe('Popover panel variant', () => {
  const popover = system.sva(system.getSlotRecipe('popover'))
  const panel = popover({ variant: 'panel' })

  it('pads the header by its own sides and top, with no shorthand left from the base', () => {
    // A `padding: 0` from the base would be emitted after these and zero the sides and top of the title.
    expect(layer(panel.header)).not.toHaveProperty('padding')
    expect(layer(panel.header)).toMatchObject({
      paddingInline: 'var(--chakra-spacing-2\\.5)',
      paddingTop: 'var(--chakra-spacing-2)',
      paddingBottom: 'var(--chakra-spacing-1\\.5)',
    })
  })

  it('pads the footer by its own sides and bottom, with no shorthand left from the base', () => {
    expect(layer(panel.footer)).not.toHaveProperty('padding')
    expect(layer(panel.footer)).toMatchObject({
      paddingInline: 'var(--chakra-spacing-2\\.5)',
      paddingTop: 'var(--chakra-spacing-2\\.5)',
      paddingBottom: 'var(--chakra-spacing-2)',
    })
  })
})
