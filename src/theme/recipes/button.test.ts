import { describe, expect, it } from 'vitest'
import { system } from '../system'

// The declarations a button gets from the recipe layer, and the media queries inside them.
const layer = (styles: unknown) => (styles as Record<string, Record<string, unknown>>)['@layer recipes']
const MD = '@media screen and (min-width: 48rem)'
const LG = '@media screen and (min-width: 64rem)'

describe('Button sort variant', () => {
  const button = system.cva(system.getRecipe('button'))
  const sort = layer(button({ variant: 'sort', size: 'sm' }))

  it("keeps the header's 12px text at every width, not the size's control text", () => {
    // The size's text comes in media queries from `md` and `lg`; the variant sets each of them.
    expect(sort.fontSize).toBe('var(--chakra-font-sizes-xs)')
    expect(sort[MD]).toEqual({ fontSize: 'var(--chakra-font-sizes-xs)' })
    expect(sort[LG]).toEqual({ fontSize: 'var(--chakra-font-sizes-xs)' })
  })

  it('draws its one icon at 12px at every width', () => {
    const icon = sort['& :where(svg)'] as Record<string, unknown>
    expect(icon.width).toBe('var(--chakra-sizes-3)')
    expect(icon[MD]).toEqual({ width: 'var(--chakra-sizes-3)', height: 'var(--chakra-sizes-3)' })
    expect(icon[LG]).toEqual({ width: 'var(--chakra-sizes-3)', height: 'var(--chakra-sizes-3)' })
  })

  it('keeps a 44px hit area on touch', () => {
    expect(sort['&::before']).toMatchObject({
      position: 'absolute',
      inset: 'calc((100% - var(--chakra-sizes-control-touch)) / 2)',
    })
  })
})

describe('Button sheet row with a second line', () => {
  const button = system.cva(system.getRecipe('button'))
  const row = layer(button({ variant: 'sheet-row', multiline: true }))

  it('keeps the row height at every width, not the size multiline minimum', () => {
    // The size's multiline minimum comes in media queries from `md` and `lg`: the variant pins each of them.
    expect(row.minHeight).toBe('var(--chakra-sizes-control-row)')
    expect(row[MD]).toMatchObject({ minHeight: 'var(--chakra-sizes-control-row)' })
    expect(row[LG]).toMatchObject({ minHeight: 'var(--chakra-sizes-control-row)' })
  })
})
