import { type Area, automaticCut, centredCut, type Size } from '~utils/images/geometry'
import type { OptionImage } from '../common'

/** The cut an image has, in pixels of `size`, which is the size of the whole image. */
export const startingArea = ({ area, thumbnail }: OptionImage, size: Size, ratio: number): Area => {
  if (area) {
    return {
      x: area.x * size.width,
      y: area.y * size.height,
      width: area.width * size.width,
      height: area.height * size.height,
    }
  }
  // Without a cut of its own, the image is shown through `object-fit: cover`
  return thumbnail ? automaticCut(size, ratio) : centredCut(size, ratio)
}
