import type { FontWeight } from './fonts'

/** The part of a loaded font (a fontkit one) that measuring needs. */
export type MeasuredFont = { unitsPerEm: number; layout: (text: string) => { advanceWidth: number } }

export type Measurer = ReturnType<typeof createMeasurer>

/**
 * Measures text before react-pdf lays it out. A block that fits on a page is kept whole, but react-pdf squeezes a
 * whole block that is taller than one, overlapping its contents: the choice needs the real height.
 */
export const createMeasurer = (fonts: Record<FontWeight, MeasuredFont | null>) => {
  const cache = new Map<string, number>()
  return (text: string, size: number, weight: FontWeight): number => {
    const key = `${weight}:${text}`
    let units = cache.get(key)
    if (units === undefined) {
      const font = fonts[weight]
      if (!font) throw new Error(`The report's font of weight ${weight} is not loaded`)
      // Decomposed, as react-pdf lays text out. fontkit remembers each glyph with the characters of its first use, so
      // an accented letter first met composed would break the text drawn later.
      units = font.layout(text.normalize('NFD')).advanceWidth / font.unitsPerEm
      cache.set(key, units)
    }
    return units * size
  }
}
