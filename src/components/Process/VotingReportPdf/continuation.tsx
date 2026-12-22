import { View } from '@react-pdf/renderer'
import type { ReactElement } from 'react'

/**
 * Repeats a table's header on the pages the table runs onto. react-pdf repeats a `fixed` child on every page its
 * parent reaches, the first included, so the block's head records its page with `Probe` and `Continued` compares
 * against it: react-pdf resolves dynamic nodes page by page, in document order.
 */
export const createContinuation = () => {
  const firstPage = new Map<number, number>()
  return {
    /** Goes inside the unbreakable head of the block. */
    Probe: ({ id }: { id: number }) => (
      <View
        render={({ pageNumber }) => {
          firstPage.set(id, pageNumber)
          return null
        }}
      />
    ),
    /** Goes right after the head. Draws nothing on the first page. */
    Continued: ({ id, children }: { id: number; children: ReactElement }) => (
      <View fixed render={({ pageNumber }) => (pageNumber > (firstPage.get(id) ?? Infinity) ? children : null)} />
    ),
  }
}
