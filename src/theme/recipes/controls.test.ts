import { describe, expect, it } from 'vitest'
import { system } from '../system'
import { dragHandle } from './dragHandle'

const button = system.cva(system.getRecipe('button'))
const input = system.cva(system.getRecipe('input'))
const textarea = system.cva(system.getRecipe('textarea'))

// The declarations a recipe layer ends up with.
const layer = (styles: unknown) => (styles as Record<string, Record<string, unknown>>)['@layer recipes']
const height = (styles: unknown) => layer(styles).height ?? layer(styles).h

// A responsive declaration: the phone value at the top, the tablet one under the `md` query (48em) and the
// desktop one under `lg` (64em).
const steps = (styles: unknown, ...props: string[]) => {
  const at = (node: Record<string, unknown>) => props.map((prop) => node[prop]).find((value) => value !== undefined)
  const rules = layer(styles)
  const media = (min: string) => {
    const key = Object.keys(rules).find((name) => name.startsWith('@media') && name.includes(`min-width: ${min}`))
    return key ? at(rules[key] as Record<string, unknown>) : undefined
  }
  return { base: at(rules), md: media('48rem'), lg: media('64rem') }
}
const var_ = (token: string) => `var(--chakra-sizes-${token})`
const touch = var_('control-touch')
const tablet = var_('control-tablet')

describe('button', () => {
  it.each(['md', 'lg', 'xl', '2xl', 'cta'] as const)('size %s is 44px, 40px, then the 34px control', (size) => {
    expect(steps(button({ size }), 'height', 'h')).toEqual({ base: touch, md: tablet, lg: var_('control-md') })
  })

  it.each(['2xs', 'xs', 'sm'] as const)('size %s is 44px, 40px, then the 28px compact control', (size) => {
    expect(steps(button({ size }), 'height', 'h')).toEqual({ base: touch, md: tablet, lg: var_('7') })
  })

  it('keeps the sidebar entry at 32px and the segment at 28px next to any size', () => {
    expect(height(button({ variant: 'nav-item', size: 'xs' }))).toBe('var(--chakra-sizes-8)')
    expect(height(button({ variant: 'nav-item', size: 'md' }))).toBe('var(--chakra-sizes-8)')
    expect(height(button({ variant: 'segment', size: 'md' }))).toBe('var(--chakra-sizes-7)')
  })

  it('draws the secondary with a ring and no border', () => {
    const outline = layer(button({ variant: 'outline' }))
    expect(outline.boxShadow).toBe('var(--chakra-shadows-shadow-control)')
    expect(outline.borderWidth).toBe('0')
    expect(outline.background).toBe('var(--chakra-colors-surface-control)')
  })

  it('fills the primary from the palette and greys it when disabled', () => {
    const solid = button({ variant: 'solid' }) as Record<string, any>
    expect(layer(solid).background).toBe('var(--chakra-colors-color-palette-solid)')
    expect(JSON.stringify(solid)).toContain('var(--chakra-colors-bg-emphasized)')
  })

  it('keeps the loading primary filled and greys only a truly disabled one', () => {
    const solid = layer(button({ variant: 'solid' })) as Record<string, any>
    const disabled = solid['&:is(:disabled, [disabled], [data-disabled], [aria-disabled=true])']
    expect(disabled['&:not([data-loading])'].background).toBe('var(--chakra-colors-bg-emphasized)')
    expect(disabled['&[data-loading]']).toEqual({ opacity: '1', cursor: 'progress' })
    expect(solid.background).toBe('var(--chakra-colors-color-palette-solid)')
  })

  // `solidEdge` is the control line for a fill too pale for the page and transparent otherwise (Fil's blue); every
  // other palette sets it to transparent (system.test.ts).
  it('edges the primary inside its fill, and not once it is greyed out', () => {
    const solid = layer(button({ variant: 'solid' })) as Record<string, any>
    expect(solid.boxShadow).toBe(
      'inset 0 0 0 var(--chakra-border-widths-hairline) var(--chakra-colors-color-palette-solid-edge, transparent)'
    )
    const disabled = solid['&:is(:disabled, [disabled], [data-disabled], [aria-disabled=true])']
    expect(disabled['&:not([data-loading])'].boxShadow).toBe('none')
  })

  it('keeps the loading secondary ringed and inked', () => {
    const outline = layer(button({ variant: 'outline' })) as Record<string, any>
    const disabled = outline['&:is(:disabled, [disabled], [data-disabled], [aria-disabled=true])']
    expect(disabled['&[data-loading]']).toEqual({ opacity: '1', cursor: 'progress' })
    expect(outline.boxShadow).toBe('var(--chakra-shadows-shadow-control)')
  })

  it('keeps the support launcher in ink while its chat is open', () => {
    const floating = layer(button({ variant: 'floating' })) as Record<string, any>
    const expanded = Object.entries(floating).find(([key]) => key.includes('expanded'))?.[1]
    expect(expanded?.background).toBe('var(--chakra-colors-bg-inverted)')
  })

  it('hovers the secondary and the discreet look one step below the selected fill', () => {
    for (const variant of ['outline', 'ghost'] as const) {
      const styles = JSON.stringify(layer(button({ variant })))
      expect(styles).toContain('var(--chakra-colors-state-hover-bg)')
      expect(styles).not.toContain('state-selected-bg')
    }
  })

  it('fills the secondary over a picture with the panel in every state, since its own fill lets the picture through', () => {
    const over = layer(button({ variant: 'over-media' })) as Record<string, any>
    const states = [
      over,
      over['@media (hover: hover)']['&:is(:hover, [data-hover]):not(:disabled, [data-disabled])'],
      Object.entries(over).find(([key]) => key.includes('aria-expanded'))?.[1],
    ]
    for (const state of states) expect(state.background).toBe('var(--chakra-colors-bg-panel)')
    expect(states[1].backgroundImage).toContain('var(--chakra-colors-state-hover-bg)')
    expect(over.boxShadow).toBe('var(--chakra-shadows-shadow-control)')
    expect(over.color).toBe('var(--chakra-colors-fg)')
  })

  it('keeps a destructive button over a picture quiet until it is pointed at', () => {
    const danger = (layer(button({ variant: 'over-media' })) as Record<string, any>)['&[data-danger]']
    expect(danger.color).toBe('var(--chakra-colors-fg-muted)')
    expect(danger['@media (hover: hover)']['&:is(:hover, [data-hover]):not(:disabled, [data-disabled])'].color).toBe(
      'var(--chakra-colors-danger-action)'
    )
  })

  it('hovers the danger secondary in its error wash in light, and in dark with the secondary tint over its fill', () => {
    const hover = '&:is(:hover, [data-hover]):not(:disabled, [data-disabled])'
    const dark = '.dark &, .dark .chakra-theme:not(.light) &'
    const secondary = layer(button({ variant: 'outline' })) as Record<string, any>
    const secondaryHover = secondary['@media (hover: hover)'][hover]
    const danger = layer(button({ variant: 'danger' })) as Record<string, any>

    expect(danger['@media (hover: hover)'][hover].background).toBe('var(--chakra-colors-status-error-bg)')
    const darkHover = danger[dark]['@media (hover: hover)'][hover]
    expect(darkHover.background).toBe(secondaryHover.background)
    expect(darkHover.backgroundImage).toBe(secondaryHover.backgroundImage)
    expect(darkHover.backgroundImage).toContain('var(--chakra-colors-state-hover-bg)')
  })
})

describe('drag handle', () => {
  const handle = system.cva(dragHandle)

  it('is the same box as a compact button over a picture at the corner of a card', () => {
    const corner = layer(handle({ placement: 'corner' })) as Record<string, any>
    const over = layer(button({ variant: 'over-media', size: 'xs' })) as Record<string, any>
    const hover = (styles: Record<string, any>) =>
      styles['@media (hover: hover)']['&:is(:hover, [data-hover]):not(:disabled, [data-disabled])']

    for (const prop of ['background', 'boxShadow', 'borderRadius', 'height']) expect(corner[prop]).toBe(over[prop])
    expect(steps(handle({ placement: 'corner' }), 'width')).toEqual({ base: touch, md: tablet, lg: var_('7') })
    expect(steps(handle({ placement: 'corner' }), 'height')).toEqual({ base: touch, md: tablet, lg: var_('7') })
    expect(hover(corner)).toMatchObject(hover(over))
    expect(corner.color).toBe(over['&[data-danger]'].color)
  })

  it('has no box beside the content', () => {
    for (const placement of ['start', 'center'] as const) {
      const styles = layer(handle({ placement }))
      expect(styles.background).toBeUndefined()
      expect(styles.boxShadow).toBeUndefined()
    }
  })
})

describe('input and textarea', () => {
  it('outline the focus in the palette focus ring with no dark override, and in the error colour when invalid', () => {
    const styles = layer(input({}))
    expect(JSON.stringify(styles)).not.toContain('dark')
    expect(JSON.stringify(styles)).toContain('var(--chakra-colors-color-palette-focus-ring)')
    expect(JSON.stringify(styles)).toContain('var(--chakra-colors-status-error-fg)')
  })

  it('are 44px, 40px, then 34px panels with a ring and no border', () => {
    const styles = layer(input({}))
    expect(steps(input({}), '--input-height')).toEqual({ base: touch, md: tablet, lg: var_('control-md') })
    expect(styles.boxShadow).toBe('var(--chakra-shadows-shadow-field)')
    expect(styles.borderWidth).toBe('0')
  })

  it('keeps phone inputs at 16px so iOS Safari does not zoom on focus', () => {
    for (const size of ['sm', 'md'] as const) {
      const fontSize = layer(input({ size })).fontSize as unknown
      expect(JSON.stringify(fontSize)).toContain('font-sizes-lg')
      expect(system.token('fontSizes.lg')).toBe('1rem')
    }
  })

  // The ring slot keeps 3:1 on the page; a pale organisation colour's fill would not.
  it('draws the focus ring in the palette ring colour, not its fill', () => {
    const styles = JSON.stringify(layer(input({})))
    expect(styles).toContain('var(--chakra-colors-color-palette-focus-ring)')
    expect(styles).not.toContain('color-palette-solid')
  })

  it('draws a 1px border where forced colours drop the ring, and 2px when invalid', () => {
    for (const recipe of [input, textarea]) {
      const forced = layer(recipe({ variant: 'outline' }))['@media (forced-colors: active)'] as Record<string, unknown>
      expect(forced).toMatchObject({ borderWidth: 'var(--chakra-border-widths-hairline)' })
      expect(forced['&:is([data-invalid], [aria-invalid=true], [data-state=invalid])']).toEqual({
        borderWidth: 'var(--chakra-border-widths-thick)',
      })
    }
  })

  it('keeps the inline variant flat', () => {
    expect(layer(input({ variant: 'inline' })).boxShadow).toBe('none')
  })

  it('has a 76px minimum height', () => {
    expect(layer(textarea({})).minHeight).toBe('var(--chakra-sizes-control-area)')
  })

  it('keeps no empty room under an inline text', () => {
    expect(layer(textarea({ variant: 'inline' })).minHeight).toBe('var(--chakra-sizes-0)')
  })

  it('is as tall as its text, in the type of its place, at size text', () => {
    const inherited = { fontSize: 'inherit', lineHeight: 'inherit', paddingBlock: 'var(--chakra-spacing-0)' }
    expect(layer(input({ variant: 'inline', size: 'text' }))).toMatchObject({
      ...inherited,
      height: 'var(--chakra-sizes-auto)',
    })
    expect(layer(textarea({ variant: 'inline', size: 'text' }))).toMatchObject(inherited)
  })
})

describe('checkbox, radio and switch', () => {
  const checkboxStyles = system.getSlotRecipe('checkbox')
  const radioStyles = system.getSlotRecipe('radioGroup')

  it('draw 16px boxes whatever the size', () => {
    for (const size of ['sm', 'md', 'lg']) {
      expect(checkboxStyles.variants?.size?.[size]?.control).toMatchObject({ boxSize: '4' })
      expect(radioStyles.variants?.size?.[size]?.itemControl).toMatchObject({ boxSize: '4' })
    }
  })

  it('fill a checked box in dark too, since no dark rule sits over the checked fill', () => {
    const checkbox = system.sva(system.getSlotRecipe('checkbox'))
    const control = layer(checkbox({ size: 'md', variant: 'solid' }).control) as Record<string, any>
    expect(JSON.stringify(control)).not.toContain('dark')
    expect(control.background).toBe('var(--chakra-colors-checkbox-empty)')
    expect(control['&:is([data-state=checked], [data-state=indeterminate])'].background).toBe(
      'var(--chakra-colors-color-palette-solid)'
    )
  })

  it('draw the unchecked outline in border.strong', () => {
    expect(checkboxStyles.variants?.variant?.solid?.control).toMatchObject({ borderColor: 'border.strong' })
    expect(radioStyles.variants?.variant?.solid?.itemControl).toMatchObject({ borderColor: 'border.strong' })
  })

  // The checked fill takes the outlined box's place: no border inside the 16px, so the tick does not change the size.
  it('drop the outline when a checkbox is checked, so the fill keeps the box size', () => {
    const checked = (checkboxStyles.variants?.variant?.solid?.control as Record<string, Record<string, unknown>>)[
      '&:is([data-state=checked], [data-state=indeterminate])'
    ]
    expect(checked.borderWidth).toBe('[0]')
  })

  it('edge the checked box, the checked ring and the checked track when the colour needs it', () => {
    const edge = 'var(--chakra-colors-color-palette-solid-edge, transparent)'
    const inner = `inset 0 0 0 {borderWidths.hairline} ${edge}`
    const checkbox = checkboxStyles.variants?.variant?.solid?.control as Record<string, Record<string, unknown>>
    expect(checkbox['&:is([data-state=checked], [data-state=indeterminate])'].boxShadow).toBe(`[${inner}]`)
    const radio = radioStyles.variants?.variant?.solid?.itemControl as Record<string, Record<string, unknown>>
    expect(radio._checked.boxShadow).toBe(`[0 0 0 {borderWidths.hairline} ${edge}, ${inner}]`)
    const track = system.getSlotRecipe('switch').variants?.variant?.solid?.control as Record<string, any>
    expect(track._checked.boxShadow).toBe(`[${inner}]`)
  })

  it('draws the switch track as a 36 by 20 box, not a pill', () => {
    const recipe = system.getSlotRecipe('switch')
    expect(recipe.variants?.size?.md?.root).toMatchObject({ '--switch-width': '36px', '--switch-height': '20px' })
    expect(recipe.variants?.variant?.solid?.control).toMatchObject({ borderRadius: 'l2' })
  })
})
