import { type Area, automaticCut, fitWithin, OPTION_IMAGE_RATIO, type Size } from './geometry'

/** The heaviest file to accept. It is for whoever takes the file: nothing here checks it. */
export const MAX_IMAGE_BYTES = 25_000_000

const WHOLE_MAX = 1600
const CUT_MAX = 800
const LOGO_MAX = 800
const JPEG_QUALITY = 0.82
// Older Safari on a phone leaves a larger canvas blank, without an error
const CANVAS_MAX = 4096

/** The browser could not open the file as an image. */
export class DamagedImageError extends Error {}

/** All of the image, and its 4:3 cut. */
export type PreparedOptionImage = { whole: Blob; cut: Blob }

const wholeArea = ({ width, height }: Size): Area => ({ x: 0, y: 0, width, height })

const paint = (source: HTMLImageElement | HTMLCanvasElement, from: Area, size: Size) => {
  const canvas = document.createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('The browser gave no canvas')
  context.imageSmoothingQuality = 'high'
  // Exactly to the canvas's edges: a last row left see-through would store an opaque photo as a heavy PNG
  context.drawImage(source, from.x, from.y, from.width, from.height, 0, 0, canvas.width, canvas.height)
  return context
}

// Safari on a phone counts the memory of a canvas until it is collected: a few photos in a row would use it up
const release = ({ canvas }: CanvasRenderingContext2D) => {
  canvas.width = 0
  canvas.height = 0
}

// A browser that ignores `imageSmoothingQuality` would leave jagged edges in a single big step
const paintByHalves = (image: HTMLImageElement, from: Area, size: Size): CanvasRenderingContext2D => {
  const double = { width: size.width * 2, height: size.height * 2 }
  const largestSide = Math.min(CANVAS_MAX, Math.max(from.width, from.height))
  if (Math.max(double.width, double.height) > largestSide) return paint(image, from, size)

  const larger = paintByHalves(image, from, double)
  try {
    return paint(larger.canvas, wholeArea(larger.canvas), size)
  } finally {
    release(larger)
  }
}

const isOpaque = (context: CanvasRenderingContext2D) => {
  const { data } = context.getImageData(0, 0, context.canvas.width, context.canvas.height)
  for (let alpha = 3; alpha < data.length; alpha += 4) if (data[alpha] < 255) return false
  return true
}

const encode = (canvas: HTMLCanvasElement, type: 'image/png' | 'image/jpeg') =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Nothing was encoded'))), type, JPEG_QUALITY)
  )

/** An area of the image as a new file: a PNG when something shows through, else the lighter of PNG and JPEG. */
const exportArea = async (image: HTMLImageElement, area: Area, size: Size) => {
  const context = paintByHalves(image, area, size)
  try {
    const png = await encode(context.canvas, 'image/png')
    if (!isOpaque(context)) return png
    const jpeg = await encode(context.canvas, 'image/jpeg')
    return jpeg.size < png.size ? jpeg : png
  } finally {
    release(context)
  }
}

// Through an <img> and not createImageBitmap: only there does every browser apply the EXIF orientation
const withImage = async <T>(file: Blob, use: (image: HTMLImageElement, size: Size) => Promise<T>): Promise<T> => {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const size = { width: image.naturalWidth, height: image.naturalHeight }
    if (!size.width || !size.height) throw new Error('The image has no size')
    return await use(image, size)
  } catch (cause) {
    throw new DamagedImageError('The file could not be opened as an image', { cause })
  } finally {
    URL.revokeObjectURL(url)
  }
}

const exportWithin = (image: HTMLImageElement, area: Area, max: number) => exportArea(image, area, fitWithin(area, max))

export const prepareOptionImage = (file: Blob): Promise<PreparedOptionImage> =>
  withImage(file, async (image, size) => ({
    whole: await exportWithin(image, wholeArea(size), WHOLE_MAX),
    cut: await exportWithin(image, automaticCut(size, OPTION_IMAGE_RATIO), CUT_MAX),
  }))

/** The cut of `area`, in pixels of the image as it is seen (EXIF applied), at most 800 px wide. */
export const prepareCut = (image: Blob, area: Area): Promise<Blob> => {
  // The height comes from the width: each side rounded alone could be a pixel away from the ratio
  const width = Math.min(CUT_MAX, Math.round(area.width))
  const size = { width, height: Math.round(width / OPTION_IMAGE_RATIO) }
  return withImage(image, (element) => exportArea(element, area, size))
}

export const prepareLogo = (file: Blob): Promise<Blob> =>
  withImage(file, (image, size) => exportWithin(image, wholeArea(size), LOGO_MAX))
