import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { render } from '~src/test-utils'
import { WholeImageDialog } from './WholeImageDialog'

// jsdom lays nothing out: the area is 600 × 400 at (100, 50), and what a picture measures is what its style says.
const AREA = { left: 100, top: 50, width: 600, height: 400 }
const { ResizeObserver } = globalThis
const isArea = (element: HTMLElement) => element.querySelector(':scope > img') !== null

beforeEach(() => {
  const size = (side: 'width' | 'height') =>
    function (this: HTMLElement) {
      // The dialog gives the focus only to what takes some room
      return isArea(this) ? AREA[side] : 1
    }
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(size('width'))
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(size('height'))
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (isArea(this)) return DOMRect.fromRect({ x: AREA.left, y: AREA.top, ...AREA })
    const [width, height] = [parseFloat(this.style.width) || 0, parseFloat(this.style.height) || 0]
    const x = AREA.left + Math.max(0, (AREA.width - width) / 2)
    return DOMRect.fromRect({ x, y: AREA.top + Math.max(0, (AREA.height - height) / 2), width, height })
  })
  Element.prototype.setPointerCapture = vi.fn()
})
afterEach(() => {
  vi.restoreAllMocks()
  Reflect.deleteProperty(Element.prototype, 'setPointerCapture')
  globalThis.ResizeObserver = ResizeObserver
})

const show = (props: Partial<Parameters<typeof WholeImageDialog>[0]> = {}) => {
  const onClose = vi.fn()
  render(
    <WholeImageDialog
      src='https://example.com/pool.jpg'
      option='Piscina'
      finalFocusEl={() => null}
      onClose={onClose}
      {...props}
    />
  )
  return { onClose, dialog: screen.getByRole('dialog') }
}
const picture = () => screen.getByAltText('Whole image of Piscina')
/** The browser has the image: it is `width` × `height`. */
const load = (width: number, height: number) => {
  const image = document.querySelector<HTMLImageElement>('[role="dialog"] img')
  Object.defineProperties(image, { naturalWidth: { value: width }, naturalHeight: { value: height } })
  fireEvent.load(image)
}
const area = () => picture().parentElement
const button = (name: string) => screen.queryByRole('button', { name })

describe('WholeImageDialog', () => {
  it('is named by the option and described by its text', () => {
    const { dialog } = show({ description: 'Obres de la **piscina**' })
    expect(dialog).toHaveAccessibleName('Piscina')
    expect(dialog).toHaveAccessibleDescription('Obres de la piscina')
    expect(within(dialog).getByText('piscina').tagName).toBe('STRONG')
  })

  it('has no description for an option without a text', () => {
    expect(show().dialog).not.toHaveAccessibleDescription()
  })

  it('starts at its close button, also when the text has a link', async () => {
    show({ description: 'Més a [la web](https://example.com)' })
    expect(screen.getByRole('link', { name: 'la web' })).toBeInTheDocument()
    await waitFor(() => expect(button('Close')).toHaveFocus())
  })

  it('waits for the image, then shows it whole', () => {
    show()
    expect(screen.getByText('loading')).toBeInTheDocument()
    expect(screen.queryByRole('img')).toBeNull()

    load(1200, 1600)
    expect(screen.queryByText('loading')).toBeNull()
    expect(screen.getByRole('img', { name: 'Whole image of Piscina' })).toHaveStyle({ width: '300px', height: '400px' })
  })

  it.each([
    ['cannot be loaded', () => fireEvent.error(document.querySelector('[role="dialog"] img'))],
    // An SVG without a size loads and draws nothing
    ['has no width', () => load(0, 150)],
    ['has no height', () => load(150, 0)],
  ])('says that the image could not be loaded when it %s', (_, fail) => {
    show()
    fail()
    expect(screen.getByRole('alert')).toHaveTextContent('The image could not be loaded.')
    expect(screen.queryByText('loading')).toBeNull()
    expect(screen.queryByRole('img')).toBeNull()
    expect(button('Enlarge')).toBeNull()
  })

  it('closes with its button', async () => {
    const { onClose } = show()
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

describe('a closer look', () => {
  // 1200 × 1600 in 600 × 400: whole at 0.25, enlarged at 0.65, which is 780 × 1040.
  const enlarged = { width: '780px', height: '1040px' }

  it('is not offered for an image that is already at its size', () => {
    show()
    load(320, 213)
    expect(button('Enlarge')).toBeNull()
    fireEvent.click(picture(), { clientX: 400, clientY: 250 })
    expect(picture()).toHaveStyle({ width: '320px', height: '213px' })
  })

  it('enlarges from the top, centred across, and reduces again', async () => {
    show()
    load(1200, 1600)
    await userEvent.click(button('Enlarge'))
    expect(picture()).toHaveStyle(enlarged)
    expect(area()).toMatchObject({ scrollLeft: 90, scrollTop: 0 })
    expect(button('Enlarge')).toBeNull()

    await userEvent.click(button('Reduce'))
    expect(picture()).toHaveStyle({ width: '300px', height: '400px' })
    expect(button('Enlarge')).toBeInTheDocument()
  })

  it('can be scrolled with the keyboard only while it is enlarged, and says so', async () => {
    show()
    load(1200, 1600)
    expect(area()).not.toHaveAttribute('tabindex')
    expect(area()).not.toHaveAttribute('role')
    await userEvent.click(button('Enlarge'))
    expect(screen.getByRole('group', { name: 'Enlarged image. Scroll to see all of it.' })).toBe(area())
    expect(area()).toHaveAttribute('tabindex', '0')
  })

  it('keeps the pressed point under the pointer', () => {
    show()
    load(1200, 1600)
    // The whole picture is at x 250 to 550 and y 50 to 450: this is its (0.8, 0.5).
    fireEvent.click(picture(), { clientX: 490, clientY: 250 })
    expect(picture()).toHaveStyle(enlarged)
    // 0.8 · 780 − 390 and 0.5 · 1040 − 200
    expect(area()).toMatchObject({ scrollLeft: 234, scrollTop: 320 })

    fireEvent.click(picture(), { clientX: 490, clientY: 250 })
    expect(picture()).toHaveStyle({ width: '300px', height: '400px' })
  })

  const drag = (from: [number, number], to: [number, number], pointerType = 'mouse') => {
    const at = ([clientX, clientY]: [number, number]) => ({ clientX, clientY, pointerType, pointerId: 1, buttons: 1 })
    fireEvent.pointerDown(picture(), at(from))
    fireEvent.pointerMove(picture(), at(to))
    fireEvent.pointerUp(picture(), { ...at(to), buttons: 0 })
    fireEvent.click(picture(), { clientX: to[0], clientY: to[1] })
  }

  it('is moved by dragging it with the mouse, which does not count as a press', async () => {
    show()
    load(1200, 1600)
    await userEvent.click(button('Enlarge'))
    drag([400, 300], [350, 180])
    expect(area()).toMatchObject({ scrollLeft: 140, scrollTop: 120 })
    expect(picture()).toHaveStyle(enlarged)
  })

  it('takes a press that trembles as a press', () => {
    show()
    load(1200, 1600)
    drag([400, 250], [402, 251])
    expect(picture()).toHaveStyle(enlarged)
  })

  it('leaves a finger to the browser, which scrolls by itself', async () => {
    show()
    load(1200, 1600)
    await userEvent.click(button('Enlarge'))
    const before = area().scrollTop
    fireEvent.pointerDown(picture(), { clientX: 400, clientY: 300, pointerType: 'touch', buttons: 1 })
    fireEvent.pointerMove(picture(), { clientX: 400, clientY: 200, pointerType: 'touch', buttons: 1 })
    expect(area().scrollTop).toBe(before)
  })

  it('goes back to the whole image when the area grows until there is nothing to enlarge', async () => {
    const resized: Array<() => void> = []
    globalThis.ResizeObserver = class {
      constructor(callback: ResizeObserverCallback) {
        resized.push(() => callback([], this))
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    show()
    load(900, 600)
    await userEvent.click(button('Enlarge'))
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(900)
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(600)
    act(() => resized.forEach((callback) => callback()))
    expect(picture()).toHaveStyle({ width: '900px', height: '600px' })
    expect(button('Reduce')).toBeNull()
    expect(area()).not.toHaveAttribute('tabindex')
  })
})
