import { system } from '../system'
import { Slider } from './slider'

type Rules = Record<string, any>
const slots = system.sva(system.getSlotRecipe('slider'))({}) as unknown as Record<string, Rules>
const layer = (slot: string): Rules => slots[slot]['@layer recipes']

describe('Slider recipe', () => {
  // Read as it ends up: Chakra's orientation comes after the base and sets a height of its own
  it('can be pressed on the whole height of the small buttons beside it, at every width', () => {
    const { minHeight, ...rules } = layer('control')
    const steps = Object.entries(rules).flatMap(([rule, value]) => (rule.startsWith('@media') ? [value.minHeight] : []))
    const button = system.cva(system.getRecipe('button'))({ size: 'xs' })['@layer recipes'] as Rules
    const buttonSteps = Object.entries(button).flatMap(([rule, value]) =>
      rule.startsWith('@media') && value.height ? [value.height] : []
    )
    expect(minHeight).toBe(button.height)
    expect(steps).toEqual(buttonSteps)
  })

  it('draws its track, fill and thumb with the tokens of the progress bars', () => {
    expect(layer('track')).toMatchObject({ background: 'var(--chakra-colors-bg-track)', boxShadow: 'none' })
    expect(layer('range').background).toBe('var(--chakra-colors-color-palette-solid)')
    expect(layer('thumb').borderColor).toBe('var(--chakra-colors-color-palette-solid)')
  })

  // In dark the ring has a colour of its own, which must not win over the one of a slider that cannot be used
  it('has a grey thumb when it is disabled, also in dark', () => {
    const { _disabled } = Slider.variants.variant.outline.thumb
    expect(_disabled).toMatchObject({ borderColor: 'border.emphasized', _dark: { borderColor: 'border.emphasized' } })
  })

  it('has the focus ring of every control on its thumb', () => {
    expect(Slider.base?.thumb).toMatchObject({
      focusVisibleRing: 'outside',
      focusRingColor: 'colorPalette.focusRing',
    })
  })
})
