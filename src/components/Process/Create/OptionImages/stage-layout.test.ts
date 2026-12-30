import { areaOf, automaticCut, clampFraming, framingOf, OPTION_IMAGE_RATIO, type Size } from '~utils/images/geometry'
import { stageLayout } from './stage-layout'

const ratio = OPTION_IMAGE_RATIO
const stage = { width: 620, height: 380 }
const centred = { x: 0.5, y: 0.5, zoom: 1 }

const layOut = (image: Size, framing = centred, on = stage) =>
  stageLayout(on, image, ratio, clampFraming(image, ratio, framing))

describe('stageLayout', () => {
  it('draws an image of the frame’s shape exactly in the frame, 12 px from the edge that is nearest', () => {
    const { frame, picture } = layOut({ width: 1600, height: 1200 })

    expect(frame.height).toBeCloseTo(356)
    expect(frame.width).toBeCloseTo(356 * ratio)
    expect(frame.x).toBeCloseTo((620 - 356 * ratio) / 2)
    expect(frame.y).toBeCloseTo(12)
    for (const side of ['x', 'y', 'width', 'height'] as const) expect(picture[side]).toBeCloseTo(frame[side])
  })

  it.each([
    ['tall', { width: 900, height: 1200 }],
    ['wide', { width: 1600, height: 427 }],
    ['square', { width: 914, height: 914 }],
    ['tiny', { width: 40, height: 30 }],
  ])('shows all of a %s image around the frame, with 12 px of air', (_, image) => {
    const { picture } = layOut(image)

    const air = Math.min(picture.x, picture.y)
    expect(air).toBeCloseTo(12)
    expect(picture.x + picture.width).toBeLessThanOrEqual(stage.width - 12 + 1e-9)
    expect(picture.y + picture.height).toBeLessThanOrEqual(stage.height - 12 + 1e-9)
  })

  it('keeps the frame 140 px wide over a very long image, which runs out of the stage', () => {
    const { frame, picture } = layOut({ width: 216, height: 1600 })

    expect(frame.width).toBe(140)
    expect(picture.height).toBeGreaterThan(stage.height)
  })

  it('gives up those 140 px before leaving a stage that is too small for them', () => {
    const { frame } = layOut({ width: 216, height: 1600 }, centred, { width: 320, height: 90 })

    expect(frame).toMatchObject({ y: 12, height: 66 })
    expect(frame.width).toBeCloseTo(88)
  })

  it.each([
    ['no size', { width: 0, height: 0 }],
    ['less than its air', { width: 300, height: 20 }],
  ])('draws nothing on a stage of %s', (_, on) => {
    expect(layOut({ width: 900, height: 1200 }, centred, on)).toBeUndefined()
  })

  it('has inside the frame what will be cut, wherever the frame is', () => {
    const random = (least: number, most: number) => least + Math.random() * (most - least)
    for (let i = 0; i < 5000; i++) {
      const image = { width: random(20, 5000), height: random(20, 5000) }
      const on = { width: random(60, 700), height: random(60, 400) }
      const framing = clampFraming(image, ratio, { x: random(0, 1), y: random(0, 1), zoom: random(1, 4) })
      const area = areaOf(image, ratio, framing)

      const { frame, picture } = stageLayout(on, image, ratio, framing)

      const scale = picture.width / image.width
      expect((frame.x - picture.x) / scale).toBeCloseTo(area.x, 5)
      expect((frame.y - picture.y) / scale).toBeCloseTo(area.y, 5)
      expect(frame.width / scale).toBeCloseTo(area.width, 5)
      expect(frame.height / scale).toBeCloseTo(area.height, 5)
      expect(Math.min(frame.x, frame.y)).toBeGreaterThanOrEqual(12 - 1e-9)
      expect(frame.x * 2 + frame.width).toBeCloseTo(on.width)
      expect(frame.y * 2 + frame.height).toBeCloseTo(on.height)
    }
  })

  it('keeps the frame still while the image moves and grows behind it', () => {
    const image = { width: 1600, height: 2000 }
    const { frame } = layOut(image)

    for (const framing of [
      framingOf(image, ratio, automaticCut(image, ratio)),
      { x: 0.1, y: 0.9, zoom: 3 },
      { x: 1, y: 1, zoom: 4 },
    ]) {
      expect(layOut(image, framing).frame).toEqual(frame)
    }
  })
})
