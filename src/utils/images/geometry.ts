export type Size = { width: number; height: number }
/** Always in pixels of the image. */
export type Area = Size & { x: number; y: number }
/** An area as shares of the image's sides, from 0 to 1. */
export type AreaShares = Area
/**
 * Where the frame is over an image: its centre, as shares of the image's sides, and how much smaller it is than the
 * largest cut.
 */
export type Framing = { x: number; y: number; zoom: number }

export const OPTION_IMAGE_RATIO = 4 / 3

/** A cut narrower than this is stretched on the voter's screen. */
export const SHARP_WIDTH = 400

// As a share of what is left over: a centred cut would behead a portrait
const TALL_CUT_START = 0.2

const MAX_ZOOM = 4

const clamp = (value: number, least: number, most: number) => Math.max(least, Math.min(most, value))

/** The largest cut of `ratio`. Each side has its own limit, so that the one that is not cut keeps its exact size. */
const largestCut = (image: Size, ratio: number): Size => ({
  width: Math.min(image.width, image.height * ratio),
  height: Math.min(image.height, image.width / ratio),
})

/** The largest area of `ratio` inside the image: centred in a wide one, near the top of a tall one. */
export const automaticCut = (image: Size, ratio: number): Area => {
  const { width, height } = largestCut(image, ratio)
  return { x: (image.width - width) / 2, y: (image.height - height) * TALL_CUT_START, width, height }
}

/** The largest area of `ratio`, in the middle of the image: what `object-fit: cover` shows. */
export const centredCut = (image: Size, ratio: number): Area => {
  const { width, height } = largestCut(image, ratio)
  return { x: (image.width - width) / 2, y: (image.height - height) / 2, width, height }
}

/** How far to zoom before the cut has to be stretched. */
export const largestZoom = (image: Size, ratio: number): number =>
  clamp(largestCut(image, ratio).width / SHARP_WIDTH, 1, MAX_ZOOM)

/** Whether there is enough to zoom for it to be worth a control. */
export const canZoom = (image: Size, ratio: number): boolean => largestZoom(image, ratio) > 1.05

const cutOf = (image: Size, ratio: number, zoom: number): Size => {
  const { width, height } = largestCut(image, ratio)
  return { width: width / zoom, height: height / zoom }
}

/** The nearest framing that can be had: with a zoom allowed, and the frame inside the image. */
export const clampFraming = (image: Size, ratio: number, framing: Framing): Framing => {
  const zoom = canZoom(image, ratio) ? clamp(framing.zoom, 1, largestZoom(image, ratio)) : 1
  const { width, height } = cutOf(image, ratio, zoom)
  const halfWidth = width / 2 / image.width
  const halfHeight = height / 2 / image.height
  return {
    x: clamp(framing.x, halfWidth, 1 - halfWidth),
    y: clamp(framing.y, halfHeight, 1 - halfHeight),
    zoom,
  }
}

/** What is inside the frame. */
export const areaOf = (image: Size, ratio: number, { x, y, zoom }: Framing): Area => {
  const { width, height } = cutOf(image, ratio, zoom)
  return {
    // Also here: a rounding error must not take the area out of the image
    x: clamp(x * image.width - width / 2, 0, image.width - width),
    y: clamp(y * image.height - height / 2, 0, image.height - height),
    width,
    height,
  }
}

/** The framing that has `area` inside the frame, or the nearest one that can be had. */
export const framingOf = (image: Size, ratio: number, area: Area): Framing =>
  clampFraming(image, ratio, {
    x: (area.x + area.width / 2) / image.width,
    y: (area.y + area.height / 2) / image.height,
    zoom: largestCut(image, ratio).width / area.width,
  })

/** Whether two framings cut the same, give or take half a pixel of the image. */
export const sameFraming = (image: Size, ratio: number, a: Framing, b: Framing): boolean => {
  const [one, other] = [areaOf(image, ratio, a), areaOf(image, ratio, b)]
  return (['x', 'y', 'width'] as const).every((key) => Math.abs(one[key] - other[key]) < 0.5)
}

/** With 4 decimals, which is enough to find the place again: the pixels are cut from the exact area. */
export const sharesOf = (area: Area, size: Size): AreaShares => {
  const share = (length: number, side: number) => Math.round((length / side) * 10_000) / 10_000
  return {
    x: share(area.x, size.width),
    y: share(area.y, size.height),
    width: share(area.width, size.width),
    height: share(area.height, size.height),
  }
}

/** The size that fits in a square of `max`, in whole pixels, never larger than the original and never under 1 px. */
export const fitWithin = ({ width, height }: Size, max: number): Size => {
  const scale = Math.min(1, max / Math.max(width, height))
  const fit = (side: number) => Math.max(1, Math.round(side * scale))
  return { width: fit(width), height: fit(height) }
}
