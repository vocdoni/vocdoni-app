import type { AreaShares } from '~utils/images/geometry'
import { DamagedImageError, type PreparedOptionImage } from '~utils/images/prepare'
import type { OptionImage } from '../common'

const SEND_SECONDS = 120

export type Slot = {
  status: 'idle' | 'uploading' | 'failed'
  /** Object URL of the cut on its way, or that failed. Missing until the file has been prepared. */
  pending?: string
  /** The last file picked could not be opened. */
  damaged?: boolean
}

export type ImageSlots = ReturnType<typeof createImageSlots>

/** What a slot sends. `whole` is a file, or the URL of the one stored when only its cut changes. */
export type ImageFiles = {
  whole: Blob | string
  cut: Blob
  /** The part of `whole` that `cut` shows. Only when a person chose it. */
  area?: AreaShares
}

/** A prepared image. It is being sent while it has a `request`, and has failed when it has none. */
type Attempt = { files: ImageFiles; cutUrl: string; request?: AbortController }

/** What a slot holds. The last file picked does not touch the attempt before it until it is ready to replace it. */
type State = {
  attempt?: Attempt
  /** Stands for the last file picked while it is prepared: a new one each time, also for the same file. */
  preparing?: symbol
  damaged?: boolean
}

const slotOf = ({ attempt, preparing, damaged }: State): Slot => {
  const isUploading = preparing || attempt?.request
  return Object.freeze({
    status: isUploading ? 'uploading' : attempt ? 'failed' : 'idle',
    pending: attempt?.cutUrl,
    damaged,
  })
}

const IDLE = slotOf({})

/** Gives up on an answer that takes too long: it may never come. */
const inTime = <T>(answer: Promise<T>): Promise<T> => {
  let timer: ReturnType<typeof setTimeout>
  const tooLate = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`No answer in ${SEND_SECONDS} s`)), SEND_SECONDS * 1000)
  })
  return Promise.race([answer, tooLate]).finally(() => clearTimeout(timer))
}

/** Follows the upload of each option's image, whatever happens meanwhile to its card or to its place in the form. */
export const createImageSlots = ({
  prepare,
  send,
  onStored,
}: {
  prepare: (file: File) => Promise<PreparedOptionImage>
  /** Stores the images and answers with their URLs, in the same order. */
  send: (images: Blob[], signal: AbortSignal) => Promise<string[]>
  onStored: (slot: string, image: OptionImage & { thumbnail: string }) => void
}) => {
  const held = new Map<string, { state: State; shown: Slot }>()
  const listeners = new Set<() => void>()

  const get = (slot: string | undefined): Slot => held.get(slot)?.shown ?? IDLE
  const stateOf = (slot: string): State => held.get(slot)?.state ?? {}

  /** The only way a slot changes, and where what it no longer holds is let go. Without a state, it is deleted. */
  const set = (slot: string, state?: State) => {
    const before = stateOf(slot).attempt
    const after = state?.attempt
    if (state) held.set(slot, { state, shown: slotOf(state) })
    else held.delete(slot)

    // Aborting a request that has already ended does nothing
    if (before?.request !== after?.request) before?.request?.abort()
    if (before && before.cutUrl !== after?.cutUrl) URL.revokeObjectURL(before.cutUrl)
  }

  const notify = () =>
    [...listeners].forEach((listener) => {
      // A listener that breaks must not leave an upload halfway
      try {
        listener()
      } catch (error) {
        console.error('Error following image uploads:', error)
      }
    })

  const change = (slot: string, state?: State) => {
    set(slot, state)
    notify()
  }

  /** The only place where a result is accepted, or dropped because the slot no longer waits for it. */
  const follow = async <T>(
    slot: string,
    work: symbol | AbortController,
    { run, done, failed }: { run: () => Promise<T>; done: (result: T) => void; failed: (error: unknown) => void }
  ) => {
    const isAwaited = () => {
      const { attempt, preparing } = stateOf(slot)
      return work === preparing || work === attempt?.request
    }
    try {
      const result = await run()
      if (isAwaited()) done(result)
    } catch (error) {
      if (isAwaited()) failed(error)
    }
  }

  const upload = (slot: string, { files, cutUrl }: Attempt) => {
    const { whole, cut, area } = files
    const isWholeStored = typeof whole === 'string'
    const request = new AbortController()
    change(slot, { attempt: { files, cutUrl, request } })
    follow(slot, request, {
      run: () => inTime(send(isWholeStored ? [cut] : [whole, cut], request.signal)),
      done: (urls) => {
        const [storedWhole, storedCut] = isWholeStored ? [whole, urls[0]] : urls
        // First, or the option would have for a moment neither an upload nor an image
        onStored(slot, { default: storedWhole, thumbnail: storedCut, ...(area && { area }) })
        change(slot, { ...stateOf(slot), attempt: undefined })
      },
      failed: (error) => {
        console.error('Error uploading image:', error)
        change(slot, { ...stateOf(slot), attempt: { files, cutUrl } })
      },
    })
  }

  const store = (slot: string, files: ImageFiles): void =>
    upload(slot, { files, cutUrl: URL.createObjectURL(files.cut) })

  return {
    get,

    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return (): void => {
        listeners.delete(listener)
      }
    },

    pick: (slot: string, file: File): void => {
      const preparing = Symbol()
      change(slot, { attempt: stateOf(slot).attempt, preparing })
      follow(slot, preparing, {
        run: () => prepare(file),
        done: (files) => store(slot, files),
        failed: (error) => {
          if (!(error instanceof DamagedImageError)) console.error('Error preparing image:', error)
          change(slot, { attempt: stateOf(slot).attempt, damaged: true })
        },
      })
    },

    /** Takes the place of whatever the slot had, a file still being prepared included, and sends. */
    store,

    retry: (slot: string): void => {
      if (get(slot).status === 'failed') upload(slot, stateOf(slot).attempt)
    },

    forget: (slot: string): void => change(slot),

    clear: (): void => {
      for (const slot of held.keys()) set(slot)
      notify()
    },
  }
}
