import {
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from 'react'
import { flushSync } from 'react-dom'
import {
  areaOf,
  automaticCut,
  clampFraming,
  type Framing,
  framingOf,
  OPTION_IMAGE_RATIO,
  sameFraming,
  type Size,
} from '~utils/images/geometry'
import type { OptionImage } from '../common'
import { startingArea } from './starting-area'

const ratio = OPTION_IMAGE_RATIO

/** Where the frame is over an image, and every way to change it. There is none until the size of the image is known. */
export const useFraming = (image: OptionImage, size: Size | undefined) => {
  const [chosen, setChosen] = useState<Framing>()
  const opened = size && framingOf(size, ratio, startingArea(image, size, ratio))
  const automatic = size && framingOf(size, ratio, automaticCut(size, ratio))
  const framing = chosen ?? opened

  // From the one before, as several movements can come between two renders
  const change = (next: (before: Framing) => Partial<Framing>) =>
    setChosen((before = opened) => clampFraming(size, ratio, { ...before, ...next(before) }))

  return {
    framing,
    isAutomatic: !!framing && sameFraming(size, ratio, framing, automatic),
    hasChanged: !!framing && !sameFraming(size, ratio, framing, opened),
    /** Moves the image under the frame. Both distances are in widths of the frame. */
    move: (dx: number, dy: number) =>
      change((before) => {
        const { width } = areaOf(size, ratio, before)
        return { x: before.x - (dx * width) / size.width, y: before.y - (dy * width) / size.height }
      }),
    zoomBy: (factor: number) => change(({ zoom }) => ({ zoom: zoom * factor })),
    zoomTo: (zoom: number) => change(() => ({ zoom })),
    reset: () => setChosen(automatic),
  }
}

type Movements = Pick<ReturnType<typeof useFraming>, 'move' | 'zoomBy'>

type Point = { x: number; y: number }
const pointOf = ({ clientX: x, clientY: y }: PointerEvent): Point => ({ x, y })

/** How far apart two fingers are. With only one, 0. */
const spreadOf = (fingers: Map<number, Point>) => {
  const [one, other = one] = fingers.values()
  return Math.hypot(one.x - other.x, one.y - other.y)
}

/** How much a wheel zooms for each unit it can count in: pixels, lines and pages. */
const WHEEL_UNITS = [0.002, 0.05, 1]
// The browser tells a pinch on a trackpad as a wheel with Ctrl and very short steps
const PINCH = 10

const KEY_STEP = 0.02
const LARGE_KEY_STEP = 0.1
const KEY_ZOOM = 1.1

/** Moves and zooms with the pointer, the wheel, a trackpad and the keys. Without the frame's width, does nothing. */
export const useFramingGestures = (
  stageRef: RefObject<HTMLElement>,
  frameWidth: number | undefined,
  { move, zoomBy }: Movements
) => {
  const fingers = useRef(new Map<number, Point>())
  const [isHeld, setIsHeld] = useState(false)
  const isReady = !!frameWidth

  const hold = (event: PointerEvent) => {
    if (!isReady || event.button !== 0 || fingers.current.size === 2) return
    event.currentTarget.setPointerCapture(event.pointerId)
    fingers.current.set(event.pointerId, pointOf(event))
    setIsHeld(true)
  }

  const release = ({ pointerId }: PointerEvent) => {
    if (fingers.current.delete(pointerId)) setIsHeld(fingers.current.size > 0)
  }

  const follow = (event: PointerEvent) => {
    const before = fingers.current.get(event.pointerId)
    if (!before) return
    // The release can go unheard, as when a menu opens over the stage
    if (!event.buttons) return release(event)

    const now = pointOf(event)
    const spreadBefore = spreadOf(fingers.current)
    fingers.current.set(event.pointerId, now)
    const spread = spreadOf(fingers.current)
    // The point between two fingers moves half as much as the one that has moved
    const step = fingers.current.size * frameWidth

    // React would draw it a frame later, and the image would trail behind the pointer
    flushSync(() => {
      if (spreadBefore && spread) zoomBy(spread / spreadBefore)
      move((now.x - before.x) / step, (now.y - before.y) / step)
    })
  }

  const onWheel = useEffectEvent((event: WheelEvent) => {
    event.preventDefault()
    const amount = event.deltaY * WHEEL_UNITS[event.deltaMode] * (event.ctrlKey ? PINCH : 1)
    flushSync(() => zoomBy(2 ** -amount))
  })

  const lastScale = useRef(1)
  const onPinch = useEffectEvent((event: Event & { scale: number }) => {
    event.preventDefault()
    // On a touch screen the fingers have already zoomed
    if (!fingers.current.size) flushSync(() => zoomBy(event.scale / lastScale.current))
    lastScale.current = event.scale
  })

  // React listens to the wheel without being able to prevent it, and does not know Safari's pinch
  useEffect(() => {
    if (!isReady) return undefined
    const stage = stageRef.current
    const onPinchStart = (event: Event) => {
      event.preventDefault()
      lastScale.current = 1
    }
    const listeners = { wheel: onWheel, gesturestart: onPinchStart, gesturechange: onPinch }
    const all = Object.entries(listeners) as [string, EventListener][]
    all.forEach(([type, listener]) => stage.addEventListener(type, listener, { passive: false }))
    return () => all.forEach(([type, listener]) => stage.removeEventListener(type, listener))
  }, [stageRef, isReady])

  const onKeyDown = (event: KeyboardEvent) => {
    if (!isReady || event.ctrlKey || event.metaKey || event.altKey) return
    const step = event.shiftKey ? LARGE_KEY_STEP : KEY_STEP
    const actions: Record<string, () => void> = {
      ArrowUp: () => move(0, -step),
      ArrowDown: () => move(0, step),
      ArrowLeft: () => move(-step, 0),
      ArrowRight: () => move(step, 0),
      '+': () => zoomBy(KEY_ZOOM),
      '=': () => zoomBy(KEY_ZOOM),
      '-': () => zoomBy(1 / KEY_ZOOM),
    }
    const action = actions[event.key]
    if (!action) return
    event.preventDefault()
    action()
  }

  return {
    isHeld,
    handlers: {
      onKeyDown,
      onPointerDown: hold,
      onPointerMove: follow,
      onPointerUp: release,
      onPointerCancel: release,
      onLostPointerCapture: release,
    },
  }
}
