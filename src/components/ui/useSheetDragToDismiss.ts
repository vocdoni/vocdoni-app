import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react'

const DRAG_SLOP_PX = 6
const FLICK_VELOCITY_PX_PER_MS = 0.11
const MIN_FLICK_DISTANCE_PX = 12
const DEFAULT_DISMISS_DISTANCE_PX = 88
const MAX_DISMISS_RATIO = 0.35
const UPWARD_FRICTION = 0.2

export interface UseSheetDragToDismissOptions {
  open?: boolean
  enabled?: boolean
  onDismiss?: () => void
}

const isScrolledElementBetween = (target: EventTarget | null, boundary: HTMLElement): boolean => {
  let node = target instanceof HTMLElement ? target : null
  while (node && node !== boundary) {
    if (node.scrollTop > 0 && node.scrollHeight > node.clientHeight) {
      return true
    }
    node = node.parentElement
  }
  return boundary.scrollTop > 0 && boundary.scrollHeight > boundary.clientHeight
}

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Interruptible downward drag-to-dismiss gesture for mobile bottom sheets.
 *
 * - Captures only the primary pointer once vertical movement passes `DRAG_SLOP_PX`, so taps on buttons/links inside
 *   the sheet fire normally and extra touch points are ignored.
 * - Yields to inner vertical scrolling whenever a scrollable container has `scrollTop > 0`.
 * - Applies rubber-band friction (`0.2x`) when pulled past the top boundary.
 * - Dismisses on downward flick velocity (`> 0.11` px/ms) or drag distance, and snaps back via GPU `transform` otherwise.
 */
export const useSheetDragToDismiss = ({ open = true, enabled = true, onDismiss }: UseSheetDragToDismissOptions) => {
  const elementRef = useRef<HTMLElement | null>(null)
  const stateRef = useRef<{
    pointerId: number | null
    startX: number
    startY: number
    lastY: number
    lastTime: number
    velocityY: number
    offsetY: number
    dragging: boolean
  }>({
    pointerId: null,
    startX: 0,
    startY: 0,
    lastY: 0,
    lastTime: 0,
    velocityY: 0,
    offsetY: 0,
    dragging: false,
  })

  const clearStyles = useCallback(() => {
    const el = elementRef.current
    if (!el) return
    el.style.transform = ''
    el.style.transition = ''
    delete el.dataset.dragging
  }, [])

  useEffect(() => {
    if (!open || !enabled) {
      stateRef.current.pointerId = null
      stateRef.current.dragging = false
      clearStyles()
    }
  }, [open, enabled, clearStyles])

  const ref = useCallback((node: HTMLElement | null) => {
    elementRef.current = node
  }, [])

  const snapBack = useCallback(() => {
    const el = elementRef.current
    if (!el) return
    delete el.dataset.dragging
    if (prefersReducedMotion()) {
      clearStyles()
      return
    }
    el.style.transition = 'transform var(--chakra-durations-fast) var(--chakra-easings-ease-out)'
    el.style.transform = 'translate3d(0, 0px, 0)'
    const onEnd = (event: TransitionEvent) => {
      if (event.propertyName !== 'transform') return
      el.removeEventListener('transitionend', onEnd)
      if (!stateRef.current.dragging) clearStyles()
    }
    el.addEventListener('transitionend', onEnd)
  }, [clearStyles])

  const onPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (!enabled || !onDismiss) return
      if (!event.isPrimary) return
      if (event.pointerType === 'mouse' && event.button !== 0) return
      const el = elementRef.current
      if (!el) return

      const target = event.target
      if (target instanceof HTMLElement && target.closest('input, textarea, select, [contenteditable="true"]')) {
        return
      }

      stateRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        lastY: event.clientY,
        lastTime: event.timeStamp || performance.now(),
        velocityY: 0,
        offsetY: 0,
        dragging: false,
      }
    },
    [enabled, onDismiss]
  )

  const onPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      const state = stateRef.current
      if (!enabled || state.pointerId !== event.pointerId) return
      const el = elementRef.current
      if (!el) return

      const dx = event.clientX - state.startX
      const dy = event.clientY - state.startY

      if (!state.dragging) {
        if (Math.abs(dy) < DRAG_SLOP_PX) return
        if (Math.abs(dx) > Math.abs(dy)) {
          state.pointerId = null
          return
        }
        if (dy > 0 && isScrolledElementBetween(event.target, el)) {
          state.pointerId = null
          return
        }
        state.dragging = true
        el.dataset.dragging = 'true'
        el.style.transition = 'none'
        el.setPointerCapture?.(event.pointerId)
      }

      const now = event.timeStamp || performance.now()
      const dt = now - state.lastTime
      if (dt > 0) {
        state.velocityY = (event.clientY - state.lastY) / dt
        state.lastY = event.clientY
        state.lastTime = now
      }

      const offset = dy < 0 ? dy * UPWARD_FRICTION : dy
      state.offsetY = offset
      el.style.transform = `translate3d(0, ${offset}px, 0)`
    },
    [enabled]
  )

  const finishGesture = useCallback(
    (event: ReactPointerEvent<HTMLElement>, cancelled: boolean) => {
      const state = stateRef.current
      if (state.pointerId !== event.pointerId) return
      const wasDragging = state.dragging
      const { offsetY, velocityY } = state
      state.pointerId = null
      state.dragging = false

      const el = elementRef.current
      if (el?.hasPointerCapture?.(event.pointerId)) {
        el.releasePointerCapture(event.pointerId)
      }

      if (!wasDragging) return
      if (cancelled || !enabled || !onDismiss) {
        snapBack()
        return
      }

      const sheetHeight = el?.getBoundingClientRect().height || 0
      const distanceThreshold =
        sheetHeight > 0
          ? Math.min(DEFAULT_DISMISS_DISTANCE_PX, sheetHeight * MAX_DISMISS_RATIO)
          : DEFAULT_DISMISS_DISTANCE_PX
      const shouldDismiss =
        offsetY >= distanceThreshold || (offsetY >= MIN_FLICK_DISTANCE_PX && velocityY > FLICK_VELOCITY_PX_PER_MS)

      if (shouldDismiss) {
        delete el?.dataset.dragging
        onDismiss()
      } else {
        snapBack()
      }
    },
    [enabled, onDismiss, snapBack]
  )

  const onPointerUp = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => finishGesture(event, false),
    [finishGesture]
  )

  const onPointerCancel = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => finishGesture(event, true),
    [finishGesture]
  )

  return {
    ref,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
  }
}
