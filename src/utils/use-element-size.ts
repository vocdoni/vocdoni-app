import { type RefObject, useLayoutEffect, useState } from 'react'
import type { Size } from '~utils/images/geometry'

/** An element's size, kept up to date. As laid out: a dialog that is scaled up as it opens already has its own. */
export const useElementSize = (ref: RefObject<HTMLElement>) => {
  const [size, setSize] = useState<Size>()
  useLayoutEffect(() => {
    const element = ref.current
    const measure = () => setSize({ width: element.offsetWidth, height: element.offsetHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref])
  return size
}
