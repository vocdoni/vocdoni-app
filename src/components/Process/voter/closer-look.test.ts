import { describe, expect, it } from 'vitest'
import { keepInPlace, scalesFor } from './closer-look'

describe('scalesFor', () => {
  const area = { width: 624, height: 560 }

  it('fits the whole image in the area, whatever its shape', () => {
    expect(scalesFor({ width: 1248, height: 560 }, area).fit).toBe(0.5)
    expect(scalesFor({ width: 624, height: 2240 }, area).fit).toBe(0.25)
  })

  it('never draws an image larger than it is, not even enlarged', () => {
    expect(scalesFor({ width: 320, height: 213 }, area)).toEqual({ fit: 1, near: 1, canEnlarge: false })
    expect(scalesFor({ width: 1248, height: 1120 }, area)).toEqual({ fit: 0.5, near: 1, canEnlarge: true })
  })

  it('enlarges 2.6 times', () => {
    const { fit, near } = scalesFor({ width: 6240, height: 5600 }, area)
    expect(near).toBeCloseTo(fit * 2.6)
  })

  it('fills at least the width with a very long image, so its small text can be read', () => {
    const { fit, near, canEnlarge } = scalesFor({ width: 1080, height: 8000 }, area)
    expect(fit).toBe(0.07)
    expect(near).toBeCloseTo(624 / 1080)
    expect(canEnlarge).toBe(true)
  })

  it('does not enlarge for less than a quarter more', () => {
    expect(scalesFor({ width: 770, height: 100 }, area).canEnlarge).toBe(false)
    expect(scalesFor({ width: 790, height: 100 }, area).canEnlarge).toBe(true)
  })
})

describe('keepInPlace', () => {
  it('scrolls so that the point of the image stays where it was in the area', () => {
    const image = { width: 2000, height: 1000 }
    expect(keepInPlace(image, 0.5, { x: 0.75, y: 0.5 }, { x: 300, y: 100 })).toEqual({ left: 450, top: 150 })
  })
})
