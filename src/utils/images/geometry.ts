export type Size = { width: number; height: number }
export type Area = Size & { x: number; y: number }

export const OPTION_IMAGE_RATIO = 4 / 3

// As a share of what is left over: a centred cut would behead a portrait
const TALL_CUT_START = 0.2

/** The largest area of `ratio` inside the image: centred in a wide one, near the top of a tall one. */
export const automaticCut = (image: Size, ratio: number): Area => {
  const width = Math.min(image.width, image.height * ratio)
  const height = Math.min(image.height, image.width / ratio)
  return { x: (image.width - width) / 2, y: (image.height - height) * TALL_CUT_START, width, height }
}

/** The size that fits in a square of `max`, in whole pixels, never larger than the original and never under 1 px. */
export const fitWithin = ({ width, height }: Size, max: number): Size => {
  const scale = Math.min(1, max / Math.max(width, height))
  const fit = (side: number) => Math.max(1, Math.round(side * scale))
  return { width: fit(width), height: fit(height) }
}
