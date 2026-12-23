import type { Area, Size } from './geometry'
import { DamagedImageError, prepareCut, prepareLogo, prepareOptionImage } from './prepare'

const URL_OF_FILE = 'blob:picked'
const picked = new Blob(['picked'])

const label = ({ width, height }: Size) => `${width}x${height}`

type Draw = {
  source: HTMLImageElement | HTMLCanvasElement
  from: number[]
  to: number[]
  canvas: Size
  smoothing: string
  held: number
}

/**
 * Stands in for the decoder and the canvas, which jsdom lacks, and notes down what is asked of them. Like a browser, it
 * refuses to draw from, read or encode a canvas without size.
 */
const stubBrowser = ({ width = 4000, height = 3000, lastAlpha = 255, pngBytes = 200, jpegBytes = 100 } = {}) => {
  const canvases = new Set<HTMLCanvasElement>()
  /** How many canvases take up memory. */
  const held = () => [...canvases].filter((canvas) => canvas.width > 0 || canvas.height > 0).length
  const draws: Draw[] = []
  const encoded = new Map<Blob, string>()
  const encodings: { type: string; quality: number; held: number }[] = []

  URL.createObjectURL = vi.fn(() => URL_OF_FILE)
  URL.revokeObjectURL = vi.fn()
  const decode = vi.fn(() => Promise.resolve())
  HTMLImageElement.prototype.decode = decode
  vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(width)
  vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(height)

  const contextOf = (canvas: HTMLCanvasElement) => ({
    canvas,
    imageSmoothingQuality: 'low',
    drawImage(source: HTMLImageElement | HTMLCanvasElement, ...numbers: number[]) {
      if (source instanceof HTMLCanvasElement && !source.width) throw new Error('Drawn from a released canvas')
      draws.push({
        source,
        // Without a source area, the whole source is drawn
        from: numbers.length > 4 ? numbers.slice(0, 4) : [0, 0, source.width, source.height],
        to: numbers.slice(-4),
        canvas: { width: canvas.width, height: canvas.height },
        smoothing: this.imageSmoothingQuality,
        held: held(),
      })
    },
    getImageData(x: number, y: number, columns: number, rows: number) {
      if (!columns || !rows) throw new Error('Read from a released canvas')
      const data = new Uint8ClampedArray(columns * rows * 4).fill(255)
      const reachesLastPixel = x + columns === canvas.width && y + rows === canvas.height
      if (reachesLastPixel) data[data.length - 1] = lastAlpha
      return { data }
    },
  })
  const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
  getContext.mockImplementation(function (this: HTMLCanvasElement) {
    canvases.add(this)
    return contextOf(this) as unknown as RenderingContext
  } as typeof HTMLCanvasElement.prototype.getContext)

  const toBlob = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob')
  toBlob.mockImplementation(function (this: HTMLCanvasElement, callback, type, quality) {
    encodings.push({ type, quality, held: held() })
    const blob = this.width ? new Blob([new Uint8Array(type === 'image/png' ? pngBytes : jpegBytes)], { type }) : null
    encoded.set(blob, label(this))
    queueMicrotask(() => callback(blob))
  })

  return {
    decode,
    getContext,
    toBlob,
    draws,
    encodings,
    held,
    sizeOf: (blob: Blob) => encoded.get(blob),
    /** The canvases each output file went through, from the picked image to its final size. */
    steps: () =>
      draws.reduce<string[][]>((files, { source, canvas }) => {
        if (source instanceof HTMLImageElement) files.push([])
        files.at(-1).push(label(canvas))
        return files
      }, []),
  }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('prepareOptionImage', () => {
  it.each([
    {
      size: { width: 4000, height: 3000 },
      whole: ['3200x2400', '1600x1200'],
      cut: ['3200x2400', '1600x1200', '800x600'],
    },
    { size: { width: 3000, height: 4000 }, whole: ['2400x3200', '1200x1600'], cut: ['1600x1200', '800x600'] },
    {
      size: { width: 8064, height: 6048 },
      whole: ['3200x2400', '1600x1200'],
      cut: ['3200x2400', '1600x1200', '800x600'],
    },
    { size: { width: 3000, height: 2000 }, whole: ['1600x1067'], cut: ['1600x1200', '800x600'] },
    { size: { width: 320, height: 213 }, whole: ['320x213'], cut: ['284x213'] },
  ])('goes down by halves from $size.width x $size.height to both files', async ({ size, whole, cut }) => {
    const browser = stubBrowser(size)
    const files = await prepareOptionImage(picked)
    expect(browser.steps()).toEqual([whole, cut])
    expect(browser.sizeOf(files.whole)).toBe(whole.at(-1))
    expect(browser.sizeOf(files.cut)).toBe(cut.at(-1))
  })

  it.each([
    { width: 3200, height: 2400, steps: ['3200x2400', '1600x1200'] },
    { width: 3199, height: 2399, steps: ['1600x1200'] },
  ])('halves only from a reduction of 2x: $width x $height', async ({ steps, ...size }) => {
    const browser = stubBrowser(size)
    await prepareOptionImage(picked)
    expect(browser.steps()[0]).toEqual(steps)
  })

  it('draws both files from the picked image, the second from its automatic cut', async () => {
    const browser = stubBrowser({ width: 3000, height: 4000 })
    await prepareOptionImage(picked)
    const fromImage = browser.draws.filter(({ source }) => source instanceof HTMLImageElement)
    expect(fromImage.map(({ from }) => from)).toEqual([
      [0, 0, 3000, 4000],
      [0, 350, 3000, 2250],
    ])
    expect((fromImage[0].source as HTMLImageElement).src).toBe(URL_OF_FILE)
  })

  it.each([
    { width: 8064, height: 6048 },
    { width: 3000, height: 2000 },
    { width: 1001, height: 333 },
    { width: 12000, height: 40000 },
    { width: 9000, height: 1 },
  ])('fills canvases of whole pixels, none over 4096 a side: $width x $height', async (size) => {
    const browser = stubBrowser(size)
    await prepareOptionImage(picked)
    for (const { canvas, to, smoothing } of browser.draws) {
      expect(to).toEqual([0, 0, canvas.width, canvas.height])
      expect(Math.max(canvas.width, canvas.height)).toBeLessThanOrEqual(4096)
      expect(smoothing).toBe('high')
    }
  })

  it('takes each halving step from the whole of the step before', async () => {
    const browser = stubBrowser()
    await prepareOptionImage(picked)
    const [, second] = browser.draws
    expect(second.from).toEqual([0, 0, 3200, 2400])
  })

  it('keeps a PNG, without trying a JPEG, when a single pixel is see-through', async () => {
    const browser = stubBrowser({ lastAlpha: 254, pngBytes: 200, jpegBytes: 100 })
    const { whole, cut } = await prepareOptionImage(picked)
    expect([whole.type, cut.type]).toEqual(['image/png', 'image/png'])
    expect(browser.encodings.map(({ type }) => type)).toEqual(['image/png', 'image/png'])
  })

  it.each([
    { pngBytes: 200, jpegBytes: 100, lighter: 'image/jpeg' },
    { pngBytes: 100, jpegBytes: 200, lighter: 'image/png' },
  ])('keeps the lighter file of an opaque image: $lighter', async ({ lighter, ...weights }) => {
    const browser = stubBrowser(weights)
    const { whole, cut } = await prepareOptionImage(picked)
    expect([whole.type, cut.type]).toEqual([lighter, lighter])
    expect(browser.encodings).toContainEqual(expect.objectContaining({ type: 'image/jpeg', quality: 0.82 }))
  })

  it('lets go of every canvas as soon as it has been used', async () => {
    const browser = stubBrowser()
    await prepareOptionImage(picked)
    // Two canvases only while one is drawn from the other
    expect(browser.draws.map(({ held }) => held)).toEqual([1, 2, 1, 2, 2])
    expect(browser.encodings.map(({ held }) => held)).toEqual([1, 1, 1, 1])
    expect(browser.held()).toBe(0)
  })

  it('revokes the object URL', async () => {
    stubBrowser()
    await prepareOptionImage(picked)
    expect(URL.createObjectURL).toHaveBeenCalledWith(picked)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(URL_OF_FILE)
  })

  describe('when it fails', () => {
    const undecodable = new Error('The source image cannot be decoded')

    it.each<[string, () => ReturnType<typeof stubBrowser>, unknown]>([
      [
        'the file cannot be decoded',
        () => {
          const browser = stubBrowser()
          browser.decode.mockRejectedValue(undecodable)
          return browser
        },
        undecodable,
      ],
      ['the image has no width', () => stubBrowser({ width: 0 }), expect.any(Error)],
      ['the image has no height', () => stubBrowser({ height: 0 }), expect.any(Error)],
      [
        'the browser gives no canvas',
        () => {
          const browser = stubBrowser()
          browser.getContext.mockReturnValue(null)
          return browser
        },
        expect.any(Error),
      ],
      [
        'nothing gets encoded',
        () => {
          // See-through, so that the PNG is the answer and nothing else looks at it
          const browser = stubBrowser({ lastAlpha: 0 })
          browser.toBlob.mockImplementation((callback) => callback(null))
          return browser
        },
        expect.any(Error),
      ],
    ])('gives a DamagedImageError and leaves nothing behind: %s', async (_, stub, cause) => {
      const browser = stub()
      const error = await prepareOptionImage(picked).catch((reason: unknown) => reason)
      expect(error).toBeInstanceOf(DamagedImageError)
      expect((error as Error).cause).toEqual(cause)
      expect(URL.revokeObjectURL).toHaveBeenCalledWith(URL_OF_FILE)
      expect(browser.held()).toBe(0)
    })

    it('lets go of the larger canvas when there is no memory for the next one', async () => {
      const browser = stubBrowser()
      const giveCanvas = browser.getContext.getMockImplementation()
      browser.getContext.mockReturnValue(null).mockImplementationOnce(giveCanvas)
      await expect(prepareOptionImage(picked)).rejects.toBeInstanceOf(DamagedImageError)
      expect(browser.draws).toHaveLength(1)
      expect(browser.held()).toBe(0)
    })
  })
})

describe('prepareLogo', () => {
  it('fits the whole logo in 800 px', async () => {
    const browser = stubBrowser({ width: 2000, height: 900, lastAlpha: 0 })
    const logo = await prepareLogo(picked)
    expect(browser.steps()).toEqual([['1600x720', '800x360']])
    expect(browser.draws[0].from).toEqual([0, 0, 2000, 900])
    expect(browser.sizeOf(logo)).toBe('800x360')
    expect(logo.type).toBe('image/png')
  })

  it('gives a DamagedImageError too', async () => {
    stubBrowser({ width: 0 })
    await expect(prepareLogo(picked)).rejects.toBeInstanceOf(DamagedImageError)
  })
})

describe('prepareCut', () => {
  const cutOf = async (area: Area, image?: Parameters<typeof stubBrowser>[0]) => {
    const browser = stubBrowser(image)
    const cut = await prepareCut(picked, area)
    return { browser, cut }
  }

  it.each([
    { width: 4000, steps: ['3200x2400', '1600x1200', '800x600'] },
    { width: 2000, steps: ['1600x1200', '800x600'] },
    { width: 1000, steps: ['800x600'] },
    { width: 799.6, steps: ['800x600'] },
    { width: 533.4, steps: ['533x400'] },
    // Rounding each side alone would give 402x301
    { width: 401.6, steps: ['402x302'] },
  ])('makes one file of an area $width px wide, down by halves to 800 px at most', async ({ width, steps }) => {
    const { browser, cut } = await cutOf({ x: 0, y: 0, width, height: (width * 3) / 4 })
    expect(browser.steps()).toEqual([steps])
    expect(browser.sizeOf(cut)).toBe(steps.at(-1))
  })

  it('has the height that goes with every width', async () => {
    const heights: string[] = []
    const expected: string[] = []
    for (let width = 1; width <= 800; width++) {
      const { browser, cut } = await cutOf({ x: 0, y: 0, width, height: (width * 3) / 4 })
      heights.push(browser.sizeOf(cut))
      expected.push(`${width}x${Math.round((width * 3) / 4)}`)
      vi.restoreAllMocks()
    }
    expect(heights).toEqual(expected)
  })

  it('draws the very area asked for', async () => {
    const { browser } = await cutOf({ x: 100.25, y: 1750.5, width: 1200, height: 900 })
    expect(browser.draws[0].from).toEqual([100.25, 1750.5, 1200, 900])
    expect((browser.draws[0].source as HTMLImageElement).src).toBe(URL_OF_FILE)
  })

  it('chooses the format as for a new image, and leaves nothing behind', async () => {
    const area = { x: 0, y: 0, width: 1600, height: 1200 }
    const photo = await cutOf(area)
    expect(photo.cut.type).toBe('image/jpeg')
    expect(photo.browser.held()).toBe(0)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(URL_OF_FILE)

    expect((await cutOf(area, { lastAlpha: 254 })).cut.type).toBe('image/png')
  })

  it('gives a DamagedImageError too', async () => {
    const browser = stubBrowser()
    browser.decode.mockRejectedValue(new Error('The source image cannot be decoded'))
    await expect(prepareCut(picked, { x: 0, y: 0, width: 400, height: 300 })).rejects.toBeInstanceOf(DamagedImageError)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(URL_OF_FILE)
  })
})
