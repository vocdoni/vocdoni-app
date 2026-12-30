import {
  type Area,
  areaOf,
  automaticCut,
  canZoom,
  centredCut,
  clampFraming,
  fitWithin,
  type Framing,
  framingOf,
  largestZoom,
  OPTION_IMAGE_RATIO,
  sameFraming,
  sharesOf,
  type Size,
} from './geometry'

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

describe('centredCut', () => {
  it.each<[string, Size, Area]>([
    ['a wide image', { width: 2000, height: 900 }, { x: 400, y: 0, width: 1200, height: 900 }],
    ['a tall image', { width: 3000, height: 4000 }, { x: 0, y: 875, width: 3000, height: 2250 }],
    ['one that already has the ratio', { width: 800, height: 600 }, { x: 0, y: 0, width: 800, height: 600 }],
  ])('leaves the same on both sides of %s', (_, image, area) => {
    expect(centredCut(image, OPTION_IMAGE_RATIO)).toEqual(area)
  })
})

describe('largestZoom', () => {
  it.each([
    ['a large image', { width: 4000, height: 3000 }, 4, true],
    ['one whose cut is under 1600 px', { width: 1200, height: 900 }, 3, true],
    ['a wide one, by the width of its cut and not its own', { width: 4000, height: 450 }, 1.5, true],
    ['one with too little to gain', { width: 420, height: 315 }, 1.05, false],
    ['one with just enough', { width: 424, height: 318 }, 1.06, true],
    ['one already stretched', { width: 320, height: 213 }, 1, false],
    ['a very long one', { width: 10000, height: 20 }, 1, false],
  ])('stops where the cut would be stretched: %s', (_, image, zoom, worthIt) => {
    expect(largestZoom(image, OPTION_IMAGE_RATIO)).toBeCloseTo(zoom, 10)
    expect(canZoom(image, OPTION_IMAGE_RATIO)).toBe(worthIt)
  })
})

describe('areaOf', () => {
  const area = (framing: Framing, image: Size = { width: 4000, height: 3000 }) =>
    areaOf(image, OPTION_IMAGE_RATIO, framing)

  it('is as many times smaller than the largest cut as the zoom, around the centre', () => {
    expect(area({ x: 0.5, y: 0.5, zoom: 1 })).toEqual({ x: 0, y: 0, width: 4000, height: 3000 })
    expect(area({ x: 0.5, y: 0.5, zoom: 2 })).toEqual({ x: 1000, y: 750, width: 2000, height: 1500 })
    expect(area({ x: 0.3, y: 0.6, zoom: 4 })).toEqual({ x: 700, y: 1425, width: 1000, height: 750 })
  })

  it.each<[string, Framing, Partial<Area>]>([
    ['top left', { x: 0, y: 0, zoom: 2 }, { x: 0, y: 0 }],
    ['bottom right', { x: 1, y: 1, zoom: 2 }, { x: 2000, y: 1500 }],
  ])('stops at the %s corner', (_, framing, corner) => {
    expect(area(framing)).toMatchObject(corner)
  })
})

describe('framingOf', () => {
  it('finds the centre and the zoom of an area', () => {
    const tall = { width: 3000, height: 4000 }
    expect(framingOf(tall, OPTION_IMAGE_RATIO, automaticCut(tall, OPTION_IMAGE_RATIO))).toEqual({
      x: 0.5,
      y: 0.36875,
      zoom: 1,
    })
    expect(framingOf(tall, OPTION_IMAGE_RATIO, { x: 0, y: 1000, width: 1500, height: 1125 })).toEqual({
      x: 0.25,
      y: 0.390625,
      zoom: 2,
    })
  })

  // The stored image may have another shape by now
  it('makes valid an area that does not fit the image', () => {
    const area = { x: 900, y: 500, width: 1200, height: 900 }
    const image = { width: 1000, height: 1000 }
    const framing = framingOf(image, OPTION_IMAGE_RATIO, area)
    expect(areaOf(image, OPTION_IMAGE_RATIO, framing)).toEqual({ x: 0, y: 250, width: 1000, height: 750 })
  })
})

describe('clampFraming', () => {
  const clamp = (image: Size, framing: Framing) => clampFraming(image, OPTION_IMAGE_RATIO, framing)
  const image = { width: 1200, height: 900 }

  it.each([
    [0.2, 1],
    [2, 2],
    [9, 3],
  ])('keeps a zoom of %d between 1 and the largest: %d', (asked, zoom) => {
    expect(clamp(image, { x: 0.5, y: 0.5, zoom: asked })).toEqual({ x: 0.5, y: 0.5, zoom })
  })

  it('leaves out a zoom that is not worth a control', () => {
    expect(clamp({ width: 410, height: 900 }, { x: 0.5, y: 0.5, zoom: 2 }).zoom).toBe(1)
  })

  it('keeps the frame inside the image, on each side of its own', () => {
    expect(clamp(image, { x: -3, y: 7, zoom: 2 })).toEqual({ x: 0.25, y: 0.75, zoom: 2 })
    expect(clamp(image, { x: 0.3, y: 0.1, zoom: 2 })).toEqual({ x: 0.3, y: 0.25, zoom: 2 })
  })

  it('lets an image without zoom be moved only along the side that is cut', () => {
    expect(clamp({ width: 300, height: 450 }, { x: 0.1, y: 0.1, zoom: 1 })).toEqual({ x: 0.5, y: 0.25, zoom: 1 })
  })
})

describe('any image, wherever its frame is', () => {
  // Always the same numbers, so that a failure can be repeated
  let seed = 1
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  const between = (least: number, most: number) => least + random() * (most - least)
  const side = () => Math.round(10 ** between(0, 4))

  const shapes: [string, () => Size][] = [
    ['wide', () => ({ width: 3000, height: 1200 })],
    ['tall', () => ({ width: 3000, height: 4000 })],
    ['4:3', () => ({ width: 4000, height: 3000 })],
    ['square', () => ({ width: 1001, height: 1001 })],
    ['tiny', () => ({ width: 7, height: 3 })],
    ['very wide', () => ({ width: 9999, height: 70 })],
    ['very tall', () => ({ width: 450, height: 9999 })],
    ['of any size', () => ({ width: side(), height: side() })],
  ]

  it.each(shapes)('is cut inside it, and gives back the framing it was cut by: %s', (_, sizeOf) => {
    let leftTheImage = 0
    let largestError = 0
    let largestSkew = 0
    for (let i = 0; i < 5000; i++) {
      const image = sizeOf()
      const asked = { x: between(-0.5, 1.5), y: between(-0.5, 1.5), zoom: between(0.5, 5) }
      const area = areaOf(image, OPTION_IMAGE_RATIO, clampFraming(image, OPTION_IMAGE_RATIO, asked))
      const again = areaOf(image, OPTION_IMAGE_RATIO, framingOf(image, OPTION_IMAGE_RATIO, area))

      const isInside =
        area.x >= 0 && area.y >= 0 && area.x + area.width <= image.width && area.y + area.height <= image.height
      if (!isInside) leftTheImage++
      largestSkew = Math.max(largestSkew, Math.abs(area.width / area.height - OPTION_IMAGE_RATIO))
      const errors = (['x', 'y', 'width', 'height'] as const).map((key) => Math.abs(area[key] - again[key]))
      largestError = Math.max(largestError, ...errors)
    }
    expect(leftTheImage).toBe(0)
    expect(largestError).toBeLessThan(1e-6)
    expect(largestSkew).toBeLessThan(1e-9)
  })
})

describe('sameFraming', () => {
  // Large enough to zoom, and a pixel of it is 0.001 of its width
  const image = { width: 1000, height: 2000 }
  const framing = { x: 0.5, y: 0.5, zoom: 1.25 }
  const isSame = (other: Partial<Framing>) => sameFraming(image, OPTION_IMAGE_RATIO, framing, { ...framing, ...other })

  it.each<[string, Partial<Framing>, Partial<Framing>]>([
    ['to the side', { x: 0.5004 }, { x: 0.5006 }],
    ['down', { y: 0.5002 }, { y: 0.4997 }],
    ['closer', { zoom: 1.2507 }, { zoom: 1.252 }],
  ])('takes less than half a pixel as no change, and more as one: %s', (_, less, more) => {
    expect(isSame(less)).toBe(true)
    expect(isSame(more)).toBe(false)
  })

  it('sees a zoom that leaves the corner of the cut where it was', () => {
    const inCorner = (zoom: number) => ({ x: 0, y: 0, zoom })
    expect(sameFraming(image, OPTION_IMAGE_RATIO, inCorner(1.25), inCorner(1.2505))).toBe(true)
    expect(sameFraming(image, OPTION_IMAGE_RATIO, inCorner(1.25), inCorner(1.252))).toBe(false)
  })

  it('does not care about a position that the edge hides', () => {
    const at = (x: number) => ({ x, y: 0.5, zoom: 1 })
    expect(sameFraming(image, OPTION_IMAGE_RATIO, at(0.1), at(0.9))).toBe(true)
  })
})

describe('sharesOf', () => {
  it('gives each side as a share of the image, with 4 decimals', () => {
    const area = { x: 100, y: 1000 / 3, width: 1200, height: 900 }
    expect(sharesOf(area, { width: 1600, height: 1200 })).toEqual({ x: 0.0625, y: 0.2778, width: 0.75, height: 0.75 })
  })
})
