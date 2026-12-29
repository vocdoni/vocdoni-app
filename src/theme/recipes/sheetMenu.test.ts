import { system } from '~theme/system'

/** Every selector path of a style object that ends up drawing an outline. */
const outlined = (styles: unknown, path = ''): string[] => {
  if (!styles || typeof styles !== 'object') return []
  return Object.entries(styles).flatMap(([key, value]) =>
    key === 'outlineStyle' && value !== 'none' ? [path] : outlined(value, `${path} ${key}`)
  )
}

describe('the frame menu ring', () => {
  it('draws on a highlighted row only while the keyboard moves it', () => {
    const styles = system.sva(system.getSlotRecipe('sheetMenu'))({ layer: 'menu', variant: 'panel' })
    const highlighted = outlined(styles).filter((path) => path.includes('data-highlighted'))

    expect(highlighted.length).toBeGreaterThan(0)
    for (const path of highlighted) expect(path).toContain('[data-keyboard]')
  })
})
