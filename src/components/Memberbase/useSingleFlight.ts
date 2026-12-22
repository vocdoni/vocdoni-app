import { useRef } from 'react'

// Lets one census write run at a time. A ref, not the mutation state: a second Enter or click can arrive before
// React re-renders.
export const useSingleFlight = () => {
  const inFlight = useRef(false)

  return {
    // False while a write is in flight: the caller sends nothing.
    start: () => {
      if (inFlight.current) return false
      inFlight.current = true
      return true
    },
    finish: () => {
      inFlight.current = false
    },
  }
}
