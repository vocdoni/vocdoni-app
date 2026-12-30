import { describe, expect, it } from 'vitest'
import { system } from '../system'
import { link } from './typography'

describe('link recipe', () => {
  // Chakra's stock `plain` hover underlines the link; the variant must cancel it so no state is underlined.
  it('never underlines the plain variant on hover', () => {
    const plain = (link.variants?.variant as Record<string, Record<string, any>>).plain
    expect(plain._hover).toMatchObject({ textDecoration: 'none' })
  })

  // A dialog focuses its first control, often a link, also after a tap: only the keyboard draws the ring.
  it('draws its focus ring for the keyboard alone', () => {
    const styles = system.cva(system.getRecipe('link'))({}) as Record<string, Record<string, unknown>>
    const layer = styles['@layer recipes']
    expect(layer['&:is(:focus, [data-focus])']).toEqual({ outline: 'none' })
    expect(layer['&:is(:focus-visible, [data-focus-visible])']).toMatchObject({
      outlineStyle: expect.stringContaining('solid'),
    })
  })

  // The base repeats its colour on hover and under `.dark &`, which beat a variant's plain `color`.
  it.each(Object.entries(link.variants?.tone ?? {}))('tone %s sets its colour in every state', (_, styles) => {
    const { color, _hover, _dark } = styles as Record<string, any>
    expect(_hover.color).toBe(color)
    expect(_dark.color).toBe(color)
    expect(_dark._hover.color).toBe(color)
  })
})
