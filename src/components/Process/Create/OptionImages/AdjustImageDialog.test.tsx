import { onlineManager } from '@tanstack/react-query'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { act, useState } from 'react'
import { fireEvent, render, screen, waitFor } from '~src/test-utils'
import { DamagedImageError } from '~utils/images/prepare'
import type { OptionImage } from '../common'
import { AdjustImageDialog } from './AdjustImageDialog'

// jsdom has no canvas
const prepareCut = vi.hoisted(() => vi.fn())
vi.mock('~utils/images/prepare', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~utils/images/prepare')>()),
  prepareCut,
}))

// jsdom lays nothing out. On this stage the frame of `portrait` is 300 × 225, over a picture of 300 × 400
const STAGE = { width: 624, height: 424 }
const portrait = { width: 1200, height: 1600 }
/** Pixels of `portrait` in each pixel of the screen, without zoom. */
const SCALE = 4

const isStage = (element: HTMLElement) => element.getAttribute('aria-label')?.startsWith('Image inside the frame')

const image: OptionImage = { default: 'https://img.example/whole.jpg', thumbnail: 'https://img.example/cut.jpg' }
const cut = new Blob(['its cut'], { type: 'image/jpeg' })

let user: UserEvent
let download: ReturnType<typeof vi.fn>
let downloaded: Blob[]
/** A new file each time, as the browser gives. */
const answer = async () => ({
  ok: true,
  blob: async () => {
    downloaded.push(new Blob(['the whole image'], { type: 'image/jpeg' }))
    return downloaded.at(-1)
  },
})

beforeEach(() => {
  user = userEvent.setup()
  const size = (side: 'width' | 'height') =>
    function (this: HTMLElement) {
      // The dialog gives the focus only to what takes some room
      return isStage(this) ? STAGE[side] : 1
    }
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(size('width'))
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(size('height'))
  Element.prototype.setPointerCapture = vi.fn()

  downloaded = []
  download = vi.fn(answer)
  vi.stubGlobal('fetch', download)
  let urls = 0
  URL.createObjectURL = () => `blob:whole-${++urls}`
  URL.revokeObjectURL = () => {}
  prepareCut.mockReset().mockResolvedValue(cut)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(Element.prototype, 'setPointerCapture')
})

type Props = Partial<Parameters<typeof AdjustImageDialog>[0]>

const show = (props: Props = {}) => {
  const onClose = vi.fn()
  const onSave = vi.fn()
  const dialog = (more: Props = {}) => (
    <AdjustImageDialog image={image} finalFocusEl={() => null} onClose={onClose} onSave={onSave} {...props} {...more} />
  )
  const { rerender, unmount } = render(dialog())
  return { onClose, onSave, unmount, update: (more: Props) => rerender(dialog(more)) }
}

const stage = () => screen.getByRole('group', { name: /^Image inside the frame/ })
const picture = () => stage().querySelector('img')
const button = (name: string) => screen.getByRole('button', { name })
const slider = () => screen.getByRole('slider', { name: 'Zoom' })
const zoom = () => slider().getAttribute('aria-valuetext')
/** In thousandths of a pixel: less than that is rounding. */
const px = (length: string) => Math.round(parseFloat(length) * 1000) / 1000
const place = () => {
  const { left, top, width } = picture().style
  return { left: px(left), top: px(top), width: px(width) }
}

/** The browser has opened the image, which is of this size. */
const load = async ({ width, height } = portrait) => {
  await waitFor(() => expect(picture()).not.toBeNull())
  Object.defineProperties(picture(), {
    naturalWidth: { value: width, configurable: true },
    naturalHeight: { value: height, configurable: true },
  })
  fireEvent.load(picture())
}
const showReady = async (props?: Props, size?: typeof portrait) => {
  const shown = show(props)
  await load(size)
  return shown
}

const finger = (pointerId: number) => ({
  down: (clientX: number, clientY: number) =>
    fireEvent.pointerDown(stage(), { pointerId, pointerType: 'touch', button: 0, buttons: 1, clientX, clientY }),
  move: (clientX: number, clientY: number) =>
    fireEvent.pointerMove(stage(), { pointerId, pointerType: 'touch', buttons: 1, clientX, clientY }),
  up: () => fireEvent.pointerUp(stage(), { pointerId, pointerType: 'touch', button: 0 }),
})
const drag = (dx: number, dy: number) => {
  const pointer = finger(1)
  pointer.down(300, 200)
  pointer.move(300 + dx, 200 + dy)
  pointer.up()
}
/** What the event leaves for the browser to do: false once it has been prevented. */
const press = (key: string, modifiers = {}) => fireEvent.keyDown(stage(), { key, ...modifiers })

describe('where it starts', () => {
  it('shows the automatic cut inside the frame, which is centred, and the rest of the image around it', async () => {
    await showReady()
    // The cut begins at 140 px of the image, 35 on the screen; the frame at (162, 99.5)
    expect(place()).toEqual({ left: 162, top: 99.5 - 35, width: 300 })
    expect(zoom()).toBe('100%')
    expect(button('Reset')).toBeDisabled()
  })

  it('shows the cut that was chosen, when there is one', async () => {
    await showReady({ image: { ...image, area: { x: 0.25, y: 0.5, width: 0.5, height: 0.28125 } } })
    expect(place()).toEqual({ left: 162 - 150, top: 99.5 - 400, width: 600 })
    expect(zoom()).toBe('200%')
    expect(button('Reset')).toBeEnabled()
  })

  it('shows the middle of an image without a cut, as voters see it', async () => {
    await showReady({ image: { default: image.default } })
    expect(place().top).toBeCloseTo(99.5 - 87.5)
    expect(button('Reset')).toBeEnabled()
  })

  it('goes on with the image it was opened with when another one takes its place', async () => {
    const { update, onSave } = await showReady()
    update({ image: { default: 'https://img.example/another.jpg' } })
    drag(0, 20)
    await user.click(button('Save'))

    expect(download).toHaveBeenCalledTimes(1)
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ whole: image.default }))
  })
})

describe('moving the image', () => {
  it('follows the pointer one to one, also out of the stage', async () => {
    await showReady()
    const before = place()
    const pointer = finger(1)

    pointer.down(300, 200)
    expect(Element.prototype.setPointerCapture).toHaveBeenCalledWith(1)
    pointer.move(300, 213)
    expect(place()).toEqual({ ...before, top: before.top + 13 })
    pointer.move(300, 170)
    expect(place()).toEqual({ ...before, top: before.top - 30 })

    pointer.up()
    pointer.move(300, 300)
    expect(place()).toEqual({ ...before, top: before.top - 30 })
  })

  it('never lets the frame out of the image', async () => {
    await showReady()
    drag(500, 500)
    expect(place()).toMatchObject({ left: 162, top: 99.5 })
    drag(-500, -500)
    expect(place()).toMatchObject({ left: 162, top: 99.5 - 175 })
  })

  it('shows that it is held for as long as it is', async () => {
    await showReady()
    expect(stage()).not.toHaveAttribute('data-held')
    finger(1).down(300, 200)
    expect(stage()).toHaveAttribute('data-held')
    finger(1).up()
    expect(stage()).not.toHaveAttribute('data-held')
  })

  it.each([
    ['is cancelled', () => fireEvent.pointerCancel(stage(), { pointerId: 1 })],
    ['is lost', () => fireEvent.lostPointerCapture(stage(), { pointerId: 1 })],
    // A menu opened over the stage takes the release
    ['was released unheard', () => fireEvent.pointerMove(stage(), { pointerId: 1, buttons: 0, clientY: 230 })],
  ])('lets go when the pointer %s', async (_, end) => {
    await showReady()
    const before = place()
    finger(1).down(300, 200)
    end()
    finger(1).move(300, 260)
    expect(place()).toEqual(before)
    expect(stage()).not.toHaveAttribute('data-held')
  })

  it('is only for the main button of a mouse', async () => {
    await showReady()
    const before = place()
    const mouse = { pointerId: 1, pointerType: 'mouse' }
    fireEvent.pointerDown(stage(), { ...mouse, button: 2, buttons: 2, clientX: 300, clientY: 200 })
    fireEvent.pointerMove(stage(), { ...mouse, buttons: 2, clientX: 300, clientY: 230 })
    expect(place()).toEqual(before)
  })

  it.each([
    ['ArrowUp', {}, { left: 0, top: -6 }],
    ['ArrowDown', {}, { left: 0, top: 6 }],
    ['ArrowLeft', {}, { left: -6, top: 0 }],
    ['ArrowRight', {}, { left: 6, top: 0 }],
    ['ArrowDown', { shiftKey: true }, { left: 0, top: 30 }],
    ['ArrowLeft', { shiftKey: true }, { left: -30, top: 0 }],
  ])('moves with %s %o', async (key, modifiers, moved) => {
    // Zoomed, so that there is room on every side
    await showReady({ image: { ...image, area: { x: 0.25, y: 0.25, width: 0.5, height: 0.28125 } } })
    const before = place()
    expect(press(key, modifiers)).toBe(false)
    expect(place().left).toBeCloseTo(before.left + moved.left)
    expect(place().top).toBeCloseTo(before.top + moved.top)
  })
})

describe('zooming', () => {
  /** The point of the image in the middle of the frame, as shares of it. */
  const middle = () => {
    const { left, top, width } = place()
    const height = (width * portrait.height) / portrait.width
    return [(STAGE.width / 2 - left) / width, (STAGE.height / 2 - top) / height]
  }

  it('grows by as much as two fingers part, around the middle of the frame', async () => {
    await showReady()
    const [x, y] = middle()
    const [one, other] = [finger(1), finger(2)]
    one.down(250, 200)
    other.down(350, 200)
    // Each one by the same, so the point between them stays. A browser tells it finger by finger, in short steps
    for (let step = 1; step <= 50; step++) {
      one.move(250 - step, 200)
      other.move(350 + step, 200)
    }

    expect(place().width).toBeCloseTo(600, 0)
    expect(middle()[0]).toBeCloseTo(x)
    expect(middle()[1]).toBeCloseTo(y)
  })

  it('also moves with the point between them', async () => {
    await showReady()
    const before = place()
    const [one, other] = [finger(1), finger(2)]
    one.down(250, 200)
    other.down(350, 200)
    one.move(250, 220)
    other.move(350, 220)
    // The first of the two steps parts them a little, and the second one undoes it
    expect(place().width).toBeCloseTo(before.width)
    expect(place().top).toBeCloseTo(before.top + 20, 0)
  })

  it('goes on with the other finger, without a jump, when one is lifted', async () => {
    await showReady()
    const [one, other] = [finger(1), finger(2)]
    one.down(250, 200)
    other.down(350, 200)
    other.move(450, 200)
    const before = place()

    other.up()
    expect(place()).toEqual(before)
    one.move(251, 203)
    expect(place().left).toBeCloseTo(before.left + 1)
    expect(place().top).toBeCloseTo(before.top + 3)
  })

  it('does not count a third finger', async () => {
    await showReady()
    finger(1).down(250, 200)
    finger(2).down(350, 200)
    const before = place()
    finger(3).down(300, 300)
    finger(3).move(300, 390)
    expect(place()).toEqual(before)
  })

  it('can take two fingers at the same point', async () => {
    await showReady()
    finger(1).down(300, 200)
    finger(2).down(300, 200)
    finger(2).move(340, 200)
    expect(place().width).toBe(300)
    finger(2).move(380, 200)
    expect(place().width).toBeCloseTo(600)
    finger(2).move(300, 200)
    expect(Number.isFinite(place().width)).toBe(true)
  })

  it.each([
    ['a mouse wheel', { deltaY: -100 }, 2 ** 0.2],
    ['a wheel that counts lines', { deltaY: -3, deltaMode: 1 }, 2 ** 0.15],
    ['a wheel that counts pages', { deltaY: -1, deltaMode: 2 }, 2],
    ['a pinch on a trackpad', { deltaY: -10, ctrlKey: true }, 2 ** 0.2],
  ])('takes %s, which does not reach the page', async (_, wheel, factor) => {
    await showReady()
    expect(fireEvent.wheel(stage(), wheel)).toBe(false)
    expect(place().width).toBeCloseTo(300 * factor)

    fireEvent.wheel(stage(), { ...wheel, deltaY: -wheel.deltaY })
    expect(place().width).toBeCloseTo(300)
  })

  // Safari tells a pinch on a trackpad with events of its own
  const gesture = (type: 'gesturestart' | 'gesturechange', scale: number) =>
    fireEvent(stage(), Object.assign(new Event(type, { bubbles: true, cancelable: true }), { scale }))

  it('takes the pinch of a trackpad in Safari', async () => {
    await showReady()
    expect(gesture('gesturestart', 1)).toBe(false)
    expect(gesture('gesturechange', 1.5)).toBe(false)
    gesture('gesturechange', 2)
    expect(place().width).toBeCloseTo(600)

    gesture('gesturestart', 1)
    gesture('gesturechange', 0.5)
    expect(place().width).toBeCloseTo(300)
  })

  it('zooms once when Safari tells of two fingers both ways', async () => {
    await showReady()
    finger(1).down(250, 200)
    finger(2).down(350, 200)
    gesture('gesturestart', 1)
    finger(2).move(400, 200)
    expect(gesture('gesturechange', 1.5)).toBe(false)
    expect(place().width).toBeCloseTo(450)
  })

  it.each([
    ['+', 1.1],
    ['=', 1.1],
    ['-', 1 / 1.1],
  ])('takes the key %s', async (key, factor) => {
    await showReady({ image: { ...image, area: { x: 0.25, y: 0.25, width: 0.5, height: 0.28125 } } })
    expect(press(key)).toBe(false)
    expect(place().width).toBeCloseTo(600 * factor)
  })

  it.each(['ctrlKey', 'metaKey', 'altKey'])('leaves the keys with %s to the browser', async (modifier) => {
    await showReady()
    const before = place()
    for (const key of ['+', '-', 'ArrowDown']) expect(press(key, { [modifier]: true })).toBe(true)
    expect(place()).toEqual(before)
  })

  it('leaves alone every other key', async () => {
    await showReady()
    expect(press('a')).toBe(true)
    expect(press('Tab')).toBe(true)
  })

  it('has a button for each way and a slider that says how much', async () => {
    await showReady()
    await user.click(button('Zoom in'))
    expect(place().width).toBeCloseTo(360)
    expect(zoom()).toBe('120%')

    act(() => slider().focus())
    fireEvent.keyDown(slider(), { key: 'ArrowRight' })
    await waitFor(() => expect(zoom()).toBe('125%'))

    await user.click(button('Zoom out'))
    await user.click(button('Zoom out'))
    expect(zoom()).toBe('100%')
    // At the end it does nothing, but the focus stays on it
    expect(button('Zoom out')).toBeEnabled()
    expect(button('Zoom out')).toHaveFocus()
  })

  it('stops where the cut would have to be stretched', async () => {
    await showReady()
    fireEvent.wheel(stage(), { deltaY: -5000 })
    expect(zoom()).toBe('300%')
    expect(slider()).toHaveAttribute('aria-valuemax', '3')
  })

  it('cannot zoom in a small image, and says so', async () => {
    await showReady({}, { width: 320, height: 213 })
    expect(screen.getByText('This image is too small to zoom in.')).toBeInTheDocument()
    expect(button('Zoom in')).toBeDisabled()
    expect(button('Zoom out')).toBeDisabled()
    expect(slider()).toHaveAttribute('aria-disabled', 'true')

    const before = place()
    fireEvent.wheel(stage(), { deltaY: -500 })
    expect(place()).toEqual(before)
    drag(10, 0)
    expect(place().left).toBeCloseTo(before.left + 10)
  })

  it('says nothing of that for an image that is large enough', async () => {
    await showReady()
    expect(screen.queryByText('This image is too small to zoom in.')).toBeNull()
  })
})

describe('Save', () => {
  it('sends nothing when nothing has changed', async () => {
    const { onClose, onSave } = await showReady()
    await user.click(button('Save'))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onSave).not.toHaveBeenCalled()
    expect(prepareCut).not.toHaveBeenCalled()
  })

  it('nor when it has ended where it began', async () => {
    const { onClose, onSave } = await showReady()
    drag(0, 20)
    drag(0, -20)
    await user.click(button('Save'))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onSave).not.toHaveBeenCalled()
  })

  it('cuts what is inside the frame, and gives it with its area over the same whole image', async () => {
    const { onClose, onSave } = await showReady()
    drag(0, 20)
    await user.click(button('Save'))

    const y = 140 - 20 * SCALE
    const [whole, area] = prepareCut.mock.lastCall
    expect(whole).toBe(downloaded[0])
    expect(area.x).toBeCloseTo(0)
    expect(area.y).toBeCloseTo(y)
    expect(area.width).toBeCloseTo(1200)
    expect(area.height).toBeCloseTo(900)
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave).toHaveBeenCalledWith({
      whole: image.default,
      cut,
      area: { x: 0, y: y / 1600, width: 1, height: 0.5625 },
    })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('gives no area for the automatic cut', async () => {
    const { onSave } = await showReady({ image: { ...image, area: { x: 0, y: 0.4, width: 1, height: 0.5625 } } })
    await user.click(button('Reset'))
    expect(place().top).toBe(99.5 - 35)
    expect(button('Reset')).toBeDisabled()

    await user.click(button('Save'))
    expect(prepareCut.mock.lastCall[1].y).toBeCloseTo(140)
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave).toHaveBeenCalledWith({ whole: image.default, cut })
  })

  it('is pressed once, however many times it is', async () => {
    const cutting = Promise.withResolvers<Blob>()
    prepareCut.mockReturnValue(cutting.promise)
    const { onSave, onClose } = await showReady()
    drag(0, 20)
    const save = button('Save')
    await user.click(save)
    await user.click(save)
    expect(save).toBeDisabled()
    expect(onSave).not.toHaveBeenCalled()

    await act(async () => cutting.resolve(cut))
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(prepareCut).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('says that the image cannot be cut, loses nothing and can be pressed again', async () => {
    prepareCut.mockRejectedValueOnce(new DamagedImageError())
    const { onSave, onClose } = await showReady()
    drag(0, 20)
    const chosen = place()
    await user.click(button('Save'))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "This file can't be opened. It may be damaged. Choose another image."
    )
    expect(place()).toEqual(chosen)
    expect(onSave).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()

    await user.click(button('Save'))
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('works without a connection, as the image is already here', async () => {
    const { onSave } = await showReady()
    onlineManager.setOnline(false)
    drag(0, 20)
    await user.click(button('Save'))
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    onlineManager.setOnline(true)
  })

  it('changes nothing if the dialog is closed before the cut is ready', async () => {
    const cutting = Promise.withResolvers<Blob>()
    prepareCut.mockReturnValue(cutting.promise)
    const { onSave, onClose, unmount } = await showReady()
    drag(0, 20)
    await user.click(button('Save'))
    await user.click(button('Cancel'))
    expect(onClose).toHaveBeenCalledTimes(1)
    unmount()

    await act(async () => cutting.resolve(cut))
    expect(onSave).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['Cancel', () => user.click(button('Cancel'))],
    ['Escape', () => user.keyboard('{Escape}')],
  ])('is not what %s does', async (_, leave) => {
    const { onClose, onSave } = await showReady()
    await waitFor(() => expect(stage()).toHaveFocus())
    drag(0, 20)
    await leave()
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(prepareCut).not.toHaveBeenCalled()
    expect(onSave).not.toHaveBeenCalled()
  })
})

describe('until the image can be adjusted', () => {
  const expectNothingToDo = () => {
    for (const name of ['Save', 'Reset', 'Zoom in', 'Zoom out']) expect(button(name)).toBeDisabled()
    expect(slider()).toHaveAttribute('aria-disabled', 'true')
    expect(button('Cancel')).toBeEnabled()
    expect(screen.queryByText('This image is too small to zoom in.')).toBeNull()
  }

  it('waits for it, with everything in its place', async () => {
    show()
    const before = stage()
    // The slider shows its thumb once it has measured it
    await screen.findByRole('slider')
    expect(screen.getByText('loading')).toBeInTheDocument()
    expectNothingToDo()
    // Nothing is held, and the keys and the wheel are the page's
    finger(1).down(300, 200)
    expect(stage()).not.toHaveAttribute('data-held')
    expect(press('ArrowDown')).toBe(true)
    expect(fireEvent.wheel(stage(), { deltaY: -100 })).toBe(true)

    await load()
    expect(screen.queryByText('loading')).toBeNull()
    expect(button('Save')).toBeEnabled()
    expect(stage()).toBe(before)
  })

  it.each([
    ['it is not there', () => download.mockResolvedValue({ ok: false, status: 404 })],
    ['its host does not let it be read', () => download.mockRejectedValue(new TypeError('Failed to fetch'))],
    [
      'there is no connection',
      () => {
        onlineManager.setOnline(false)
        download.mockRejectedValue(new TypeError('Failed to fetch'))
      },
    ],
  ])('says that it could not be loaded when %s, and tries again', async (_, fail) => {
    fail()
    show()
    expect(await screen.findByRole('alert')).toHaveTextContent('The image could not be loaded.')
    expect(screen.queryByText('loading')).toBeNull()
    expectNothingToDo()

    onlineManager.setOnline(true)
    download.mockImplementation(answer)
    await user.click(button('Try again'))
    expect(stage()).toHaveFocus()
    await load()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(button('Save')).toBeEnabled()
  })

  it.each([
    ['are not an image', () => fireEvent.error(picture())],
    ['have no size', () => load({ width: 0, height: 0 })],
  ])('says so as well when its bytes %s', async (_, fail) => {
    show()
    await waitFor(() => expect(picture()).not.toBeNull())
    await fail()
    expect(screen.getByRole('alert')).toHaveTextContent('The image could not be loaded.')
    expectNothingToDo()

    await user.click(button('Try again'))
    expect(screen.getByText('loading')).toBeInTheDocument()
    await waitFor(() => expect(picture()).toHaveAttribute('src', 'blob:whole-2'))
    await load()
    expect(button('Save')).toBeEnabled()
  })
})

describe('the focus', () => {
  it('starts on the image, which says how to move it', async () => {
    show()
    await waitFor(() => expect(stage()).toHaveFocus())
    expect(stage()).toHaveAccessibleName('Image inside the frame. Arrow keys move it, plus and minus zoom.')
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Adjust the image')
    expect(screen.getByRole('dialog')).toHaveAccessibleDescription(
      'Drag the image and zoom in. Voters will see what is inside the frame.'
    )
    await load()
    expect(stage()).toHaveFocus()
    expect(picture()).toHaveAttribute('alt', '')
  })

  it('goes to the image from "Reset", which cannot be pressed any more', async () => {
    await showReady()
    drag(0, 20)
    await user.click(button('Reset'))
    expect(stage()).toHaveFocus()
  })

  it('waits on the image while it is cut, and is back on "Save" if that fails', async () => {
    const cutting = Promise.withResolvers<Blob>()
    prepareCut.mockReturnValue(cutting.promise)
    await showReady()
    drag(0, 20)
    await user.click(button('Save'))
    expect(stage()).toHaveFocus()

    await act(async () => cutting.reject(new DamagedImageError()))
    await waitFor(() => expect(button('Save')).toHaveFocus())
  })

  it('stays where the user has taken it meanwhile', async () => {
    const cutting = Promise.withResolvers<Blob>()
    prepareCut.mockReturnValue(cutting.promise)
    await showReady()
    drag(0, 20)
    await user.click(button('Save'))
    button('Cancel').focus()

    await act(async () => cutting.reject(new DamagedImageError()))
    await screen.findByRole('alert')
    expect(button('Cancel')).toHaveFocus()
  })

  it('goes on closing where it is told to', async () => {
    const Page = () => {
      const [isOpen, setIsOpen] = useState(true)
      return (
        <>
          <button id='opener'>Opener</button>
          {isOpen && (
            <AdjustImageDialog
              image={image}
              finalFocusEl={() => document.getElementById('opener')}
              onClose={() => setIsOpen(false)}
              onSave={() => {}}
            />
          )}
        </>
      )
    }
    render(<Page />)
    await waitFor(() => expect(stage()).toHaveFocus())
    await user.click(button('Cancel'))
    await waitFor(() => expect(button('Opener')).toHaveFocus())
  })
})
