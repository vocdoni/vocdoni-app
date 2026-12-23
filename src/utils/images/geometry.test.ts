import { automaticCut, fitWithin, OPTION_IMAGE_RATIO } from './geometry'

describe('automaticCut', () => {
  const cut = (width: number, height: number) => automaticCut({ width, height }, OPTION_IMAGE_RATIO)

  it('centres the cut of a wide image', () => {
    expect(cut(2000, 900)).toEqual({ x: 400, y: 0, width: 1200, height: 900 })
  })

  it('starts the cut of a tall image at 20% of what is left over', () => {
    expect(cut(3000, 4000)).toEqual({ x: 0, y: 350, width: 3000, height: 2250 })
  })

  it('treats a square as a tall image', () => {
    expect(cut(800, 800)).toEqual({ x: 0, y: 40, width: 800, height: 600 })
  })

  it('takes the whole of an image that already has the ratio', () => {
    expect(cut(4000, 3000)).toEqual({ x: 0, y: 0, width: 4000, height: 3000 })
  })

  it('keeps the fractions, so that the ratio stays exact', () => {
    const { x, width, height } = cut(3000, 2000)
    expect(x).toBeCloseTo(166.667, 3)
    expect(width).toBeCloseTo(2666.667, 3)
    expect(height).toBe(2000)
  })

  it.each([
    [1, 1],
    [1, 5000],
    [5000, 1],
    [1001, 333],
    [333, 1001],
  ])('stays inside an image of %i x %i', (width, height) => {
    const area = cut(width, height)
    expect(area.width / area.height).toBeCloseTo(OPTION_IMAGE_RATIO, 10)
    expect(Math.min(area.x, area.y)).toBeGreaterThanOrEqual(0)
    expect(area.x + area.width).toBeLessThanOrEqual(width)
    expect(area.y + area.height).toBeLessThanOrEqual(height)
  })
})

describe('fitWithin', () => {
  it.each([
    ['a wide image', { width: 4000, height: 3000 }, { width: 1600, height: 1200 }],
    ['a tall image', { width: 3000, height: 4000 }, { width: 1200, height: 1600 }],
    ['a side that ends in a fraction', { width: 3000, height: 2000 }, { width: 1600, height: 1067 }],
    ['a small area with fractions', { width: 284, height: 212.6 }, { width: 284, height: 213 }],
  ])('scales %s to whole pixels', (_, size, fitted) => {
    expect(fitWithin(size, 1600)).toEqual(fitted)
  })

  it.each([
    { width: 1600, height: 900 },
    { width: 320, height: 213 },
  ])('never enlarges $width x $height', (size) => {
    expect(fitWithin(size, 1600)).toEqual(size)
  })

  it.each([
    [
      { width: 10000, height: 1 },
      { width: 800, height: 1 },
    ],
    [
      { width: 1, height: 10000 },
      { width: 1, height: 800 },
    ],
    [
      { width: 0.4, height: 0.3 },
      { width: 1, height: 1 },
    ],
  ])('never leaves a side without pixels: %o', (size, fitted) => {
    expect(fitWithin(size, 800)).toEqual(fitted)
  })
})
