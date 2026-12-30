import { system } from '~theme/system'
import { CALLOUT_ARROW } from './floating'

// The nudge's distance is worked out from a number the theme draws in CSS
it('knows the size of the arrow the callout draws', () => {
  const styles = JSON.stringify(system.sva(system.getSlotRecipe('tooltip'))({ variant: 'callout' }).arrow)
  expect(styles).toContain('calc(var(--chakra-sizes-dot) + var(--chakra-sizes-0\\\\.5))')

  const px = (value: string) => (value.endsWith('rem') ? parseFloat(value) * 16 : parseFloat(value))
  expect(px(system.token('sizes.dot')) + px(system.token('sizes.0.5'))).toBe(CALLOUT_ARROW)
})
