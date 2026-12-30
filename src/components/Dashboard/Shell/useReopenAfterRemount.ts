import { useEffect, useState } from 'react'

// A language switch remounts the whole router (`Providers`), and every menu with it: this outlives that
let asked: string | undefined

/** Lets the menu named `id` come back open after the remount it is about to cause. */
export const useReopenAfterRemount = (id: string) => {
  const [reopened] = useState(() => asked === id)

  useEffect(() => {
    if (asked === id) asked = undefined
  }, [id])

  return {
    reopened,
    reopen: () => {
      asked = id
    },
    forget: () => {
      asked = undefined
    },
  }
}
