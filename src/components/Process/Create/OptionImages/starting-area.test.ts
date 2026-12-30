import { type Area, areaOf, framingOf, OPTION_IMAGE_RATIO, sharesOf, type Size } from '~utils/images/geometry'
import type { OptionImage } from '../common'
import { startingArea } from './starting-area'

const whole = 'https://img.example/whole.jpg'
const thumbnail = 'https://img.example/cut.jpg'
const tall = { width: 3000, height: 4000 }

const start = (image: OptionImage, size: Size = tall) => startingArea(image, size, OPTION_IMAGE_RATIO)

describe('startingArea', () => {
  it.each<[string, OptionImage, Area]>([
    [
      'the one that was chosen',
      { default: whole, thumbnail, area: { x: 0.25, y: 0.5, width: 0.5, height: 0.28125 } },
      { x: 750, y: 2000, width: 1500, height: 1125 },
    ],
    ['the automatic one of a new image', { default: whole, thumbnail }, { x: 0, y: 350, width: 3000, height: 2250 }],
    // Voters see it through `object-fit: cover`
    ['the middle of an image with one size', { default: whole }, { x: 0, y: 875, width: 3000, height: 2250 }],
  ])('is the cut that voters see: %s', (_, image, area) => {
    expect(start(image)).toEqual(area)
  })

  it.each([
    ['as it was', { width: 1600, height: 1200 }],
    ['made smaller since', { width: 1200, height: 900 }],
  ])('finds the chosen cut again in the whole image, %s', (_, size) => {
    const chosen = { x: 123.4, y: 234.5, width: 987.6, height: 740.7 }
    const image = { default: whole, thumbnail, area: sharesOf(chosen, { width: 1600, height: 1200 }) }

    const found = areaOf(size, OPTION_IMAGE_RATIO, framingOf(size, OPTION_IMAGE_RATIO, start(image, size)))

    const scale = size.width / 1600
    expect(Math.abs(found.x - chosen.x * scale)).toBeLessThan(0.5)
    expect(Math.abs(found.y - chosen.y * scale)).toBeLessThan(0.5)
    expect(Math.abs(found.width - chosen.width * scale)).toBeLessThan(0.5)
  })
})
