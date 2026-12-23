import type { Size } from '~utils/images/geometry'

type Point = { x: number; y: number }

const ENLARGEMENT = 2.6
/** Less than this is not worth a control. */
const LEAST_ENLARGEMENT = 1.25

/** How large to draw an image in an area, whole and enlarged, as shares of its own size, which it never exceeds. */
export const scalesFor = (image: Size, area: Size) => {
  const fit = Math.min(1, area.width / image.width, area.height / image.height)
  // A very long image is tiny when whole: enlarged, it fills at least the width
  const near = Math.min(1, Math.max(fit * ENLARGEMENT, area.width / image.width))
  return { fit, near, canEnlarge: near >= fit * LEAST_ENLARGEMENT }
}

/** Where to scroll an image drawn at `scale` so that `point` (shares of the image) is at `place` (pixels of the area). */
export const keepInPlace = (image: Size, scale: number, point: Point, place: Point) => ({
  left: point.x * image.width * scale - place.x,
  top: point.y * image.height * scale - place.y,
})
