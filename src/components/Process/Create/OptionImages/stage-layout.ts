import { type Area, areaOf, centredCut, type Framing, type Size } from '~utils/images/geometry'

/** What is left between the edge of the stage and an image that is seen whole. */
const AIR = 12

const LEAST_FRAME_WIDTH = 140

/** Where the frame and the image behind it go on a stage. Nothing while there is no room for them. */
export const stageLayout = (stage: Size, image: Size, ratio: number, framing: Framing) => {
  const room = { width: stage.width - 2 * AIR, height: stage.height - 2 * AIR }
  // Of the cut in the middle, the one that needs the same room on every side
  const cut = centredCut(image, ratio)
  const fits = Math.min((room.width * cut.width) / image.width, (room.height * ratio * cut.height) / image.height)
  const width = Math.min(Math.max(fits, LEAST_FRAME_WIDTH), room.width, room.height * ratio)
  if (width <= 0) return undefined

  const height = width / ratio
  const frame: Area = { x: (stage.width - width) / 2, y: (stage.height - height) / 2, width, height }
  const area = areaOf(image, ratio, framing)
  const scale = width / area.width
  const picture: Area = {
    x: frame.x - area.x * scale,
    y: frame.y - area.y * scale,
    width: image.width * scale,
    height: image.height * scale,
  }
  return { frame, picture }
}
