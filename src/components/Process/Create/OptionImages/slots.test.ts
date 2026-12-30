import type { AreaShares } from '~utils/images/geometry'
import { DamagedImageError, type PreparedOptionImage } from '~utils/images/prepare'
import { createImageSlots, type ImageSlots } from './slots'

const damagedFile = new DamagedImageError('Not an image')
const networkError = new Error('Network down')
const aborted = new DOMException('Aborted', 'AbortError')

/** Lets everything that is already settled reach the store. */
const flush = () => vi.advanceTimersByTimeAsync(0)

let slots: ImageSlots
let onStored: ReturnType<typeof vi.fn<(slot: string, image: { default: string; thumbnail: string }) => void>>

// Neither ends by itself, also after an abort: the tests decide when and how, so that they can be late
let preparations: PromiseWithResolvers<PreparedOptionImage>[]
let requests: (PromiseWithResolvers<string[]> & { images: Blob[]; signal: AbortSignal })[]

let createdUrls: string[]
let revokedUrls: string[]
let revokedWhilePending: string[]

/** Picks a file. Its prepared images are named after it, and so are the URLs of its cut and of what gets stored. */
const pick = (slot: string, name: string) => {
  slots.pick(slot, new File([name], name))
  const preparation = preparations.at(-1)
  return {
    ready: () => {
      preparation.resolve({ whole: new File([], `${name}-whole`), cut: new File([], `${name}-cut`) })
      return flush()
    },
    fails: (error: unknown = damagedFile) => {
      preparation.reject(error)
      return flush()
    },
  }
}

const storedImage = (name: string) => ({ default: `https://${name}-whole`, thumbnail: `https://${name}-cut` })

const namesSent = () => requests.map(({ images }) => images.map((image) => (image as File).name))

const answer = (request: number) => {
  requests[request].resolve(namesSent()[request].map((name) => `https://${name}`))
  return flush()
}

const fail = (request: number, error: unknown = networkError) => {
  requests[request].reject(error)
  return flush()
}

/** The errors logged since the last time. A test that leaves one unread fails. */
const readLog = () => {
  const errors = vi.mocked(console.error).mock.calls.map((call) => call.at(-1))
  vi.mocked(console.error).mockClear()
  return errors
}

const sending = async (slot: string, name: string) => {
  await pick(slot, name).ready()
}

const failed = async (slot: string, name: string) => {
  await sending(slot, name)
  await fail(requests.length - 1)
  readLog()
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(console, 'error').mockImplementation(() => {})

  preparations = []
  requests = []
  createdUrls = []
  revokedUrls = []
  revokedWhilePending = []
  onStored = vi.fn()

  slots = createImageSlots({
    prepare: () => {
      preparations.push(Promise.withResolvers())
      return preparations.at(-1).promise
    },
    send: (images, signal) => {
      requests.push({ ...Promise.withResolvers<string[]>(), images, signal })
      return requests.at(-1).promise
    },
    onStored,
  })

  URL.createObjectURL = vi.fn((file: File) => {
    createdUrls.push(`blob:${file.name}`)
    return createdUrls.at(-1)
  })
  URL.revokeObjectURL = vi.fn((url: string) => {
    revokedUrls.push(url)
    if (['a', 'b', 'c'].some((slot) => slots.get(slot).pending === url)) revokedWhilePending.push(url)
  })
})

// Holds for every story told below, however it ends
afterEach(async () => {
  slots.clear()
  requests.forEach(({ reject }) => reject(aborted))
  await flush()

  expect(revokedUrls.toSorted()).toEqual(createdUrls.toSorted())
  expect(revokedWhilePending).toEqual([])
  expect(readLog()).toEqual([])
  expect(vi.getTimerCount()).toBe(0)
  vi.useRealTimers()
})

describe('pick', () => {
  it('uploads: without a picture while the file is prepared, with its cut while it is sent', async () => {
    const photo = pick('a', 'photo')
    expect(slots.get('a')).toEqual({ status: 'uploading' })
    expect(requests).toHaveLength(0)

    await photo.ready()
    expect(slots.get('a')).toEqual({ status: 'uploading', pending: 'blob:photo-cut' })
    expect(namesSent()).toEqual([['photo-whole', 'photo-cut']])
  })

  it.each([
    ['before', 'first'],
    ['after', 'last'],
  ])('drops a file still being prepared when a newer one is picked, if it is ready %s it', async (_, order) => {
    const older = pick('a', 'older')
    const newer = pick('a', 'newer')

    if (order === 'first') {
      await older.ready()
      expect(slots.get('a')).toEqual({ status: 'uploading' })
    }
    await newer.ready()
    if (order === 'last') await older.ready()

    expect(slots.get('a')).toEqual({ status: 'uploading', pending: 'blob:newer-cut' })
    expect(namesSent()).toEqual([['newer-whole', 'newer-cut']])
  })

  it('ignores that a file was damaged when a newer one was picked', async () => {
    const older = pick('a', 'older')
    const newer = pick('a', 'newer')

    await older.fails()
    expect(slots.get('a')).toEqual({ status: 'uploading' })

    await newer.ready()
    expect(slots.get('a')).toEqual({ status: 'uploading', pending: 'blob:newer-cut' })
  })

  it('lets the upload before it go on until the new file is ready, then takes its place', async () => {
    await sending('a', 'older')

    const newer = pick('a', 'newer')
    expect(slots.get('a')).toEqual({ status: 'uploading', pending: 'blob:older-cut' })
    expect(requests[0].signal.aborted).toBe(false)

    await newer.ready()
    expect(slots.get('a')).toEqual({ status: 'uploading', pending: 'blob:newer-cut' })
    expect(requests[0].signal.aborted).toBe(true)
    expect(requests[1].signal.aborted).toBe(false)
  })

  it('stores the upload before it when that ends while the new file is prepared', async () => {
    await sending('a', 'older')
    const newer = pick('a', 'newer')

    await answer(0)
    expect(onStored.mock.calls).toEqual([['a', storedImage('older')]])
    expect(slots.get('a')).toEqual({ status: 'uploading' })

    await newer.ready()
    await answer(1)
    expect(onStored.mock.calls).toEqual([
      ['a', storedImage('older')],
      ['a', storedImage('newer')],
    ])
    expect(slots.get('a')).toEqual({ status: 'idle' })
  })

  it('goes on with the new file when the upload before it fails meanwhile', async () => {
    await sending('a', 'older')
    const newer = pick('a', 'newer')

    await fail(0)
    expect(readLog()).toEqual([networkError])
    expect(slots.get('a')).toEqual({ status: 'uploading', pending: 'blob:older-cut' })

    await newer.ready()
    expect(slots.get('a')).toEqual({ status: 'uploading', pending: 'blob:newer-cut' })
  })

  it('takes the place of a failed upload once the file is ready', async () => {
    await failed('a', 'older')

    const newer = pick('a', 'newer')
    expect(slots.get('a')).toEqual({ status: 'uploading', pending: 'blob:older-cut' })

    await newer.ready()
    expect(slots.get('a')).toEqual({ status: 'uploading', pending: 'blob:newer-cut' })
    expect(namesSent()[1]).toEqual(['newer-whole', 'newer-cut'])
  })

  it.each([
    ['being sent', sending],
    ['that failed', failed],
  ])('takes the place of an upload %s with the newest file only', async (_, reachState) => {
    await reachState('a', 'photo')
    const older = pick('a', 'older')
    const newer = pick('a', 'newer')

    await older.ready()
    expect(slots.get('a')).toEqual({ status: 'uploading', pending: 'blob:photo-cut' })

    await newer.ready()
    expect(slots.get('a')).toEqual({ status: 'uploading', pending: 'blob:newer-cut' })
    expect(requests).toHaveLength(2)
  })

  it.each([
    ['nothing', () => {}, undefined],
    ['an upload being sent', sending, 'blob:photo-cut'],
    ['a failed upload', failed, 'blob:photo-cut'],
  ])('forgets that the last file, picked over %s, was damaged', async (_, reachState, pending) => {
    await reachState('a', 'photo')
    await pick('a', 'broken').fails()

    pick('a', 'newer')
    expect(slots.get('a')).toEqual({ status: 'uploading', pending })
  })
})

describe('a damaged file', () => {
  it('leaves an empty slot idle', async () => {
    await pick('a', 'broken').fails()

    expect(slots.get('a')).toEqual({ status: 'idle', damaged: true })
  })

  it('leaves the upload before it under way, up to its end', async () => {
    await sending('a', 'photo')

    await pick('a', 'broken').fails()
    expect(slots.get('a')).toEqual({ status: 'uploading', pending: 'blob:photo-cut', damaged: true })
    expect(requests[0].signal.aborted).toBe(false)

    await answer(0)
    expect(onStored.mock.calls).toEqual([['a', storedImage('photo')]])
    expect(slots.get('a')).toEqual({ status: 'idle', damaged: true })
  })

  it('leaves the upload before it free to fail', async () => {
    await sending('a', 'photo')
    await pick('a', 'broken').fails()

    await fail(0)
    expect(readLog()).toEqual([networkError])
    expect(slots.get('a')).toEqual({ status: 'failed', pending: 'blob:photo-cut', damaged: true })
  })

  it('leaves the upload before it stored when it ended meanwhile', async () => {
    await sending('a', 'photo')
    const broken = pick('a', 'broken')
    await answer(0)

    await broken.fails()
    expect(slots.get('a')).toEqual({ status: 'idle', damaged: true })
  })

  it('leaves the upload before it failed, with its files, when it failed meanwhile', async () => {
    await sending('a', 'photo')
    const broken = pick('a', 'broken')
    await fail(0)
    readLog()

    await broken.fails()
    expect(slots.get('a')).toEqual({ status: 'failed', pending: 'blob:photo-cut', damaged: true })

    slots.retry('a')
    expect(namesSent()[1]).toEqual(['photo-whole', 'photo-cut'])
  })

  it('leaves a failed upload as it was', async () => {
    await failed('a', 'photo')

    await pick('a', 'broken').fails()
    expect(slots.get('a')).toEqual({ status: 'failed', pending: 'blob:photo-cut', damaged: true })
  })

  it('is also what any other error while preparing means, which is logged', async () => {
    const bug = new TypeError('Not a function')
    await pick('a', 'photo').fails(bug)

    expect(slots.get('a')).toEqual({ status: 'idle', damaged: true })
    expect(readLog()).toEqual([bug])
  })
})

describe('a stored image', () => {
  it('is handed over before its upload goes', async () => {
    const seen: unknown[] = []
    onStored.mockImplementation(() => seen.push(slots.get('a'), [...revokedUrls]))
    await sending('a', 'photo')

    await answer(0)
    expect(onStored.mock.calls).toEqual([['a', storedImage('photo')]])
    expect(seen).toEqual([{ status: 'uploading', pending: 'blob:photo-cut' }, []])
    expect(slots.get('a')).toEqual({ status: 'idle' })
    expect(revokedUrls).toEqual(['blob:photo-cut'])
  })

  it('counts as failed when it cannot be handed over', async () => {
    const bug = new Error('The form broke')
    onStored.mockImplementationOnce(() => {
      throw bug
    })
    await sending('a', 'photo')

    await answer(0)
    expect(readLog()).toEqual([bug])
    expect(slots.get('a')).toEqual({ status: 'failed', pending: 'blob:photo-cut' })

    slots.retry('a')
    await answer(1)
    expect(slots.get('a')).toEqual({ status: 'idle' })
  })

  it.each(['forget', 'pick'] as const)('may be answered with a %s', async (call) => {
    onStored.mockImplementationOnce(() => (call === 'pick' ? void pick('a', 'newer') : slots.forget('a')))
    await sending('a', 'photo')

    await answer(0)
    expect(slots.get('a')).toEqual({ status: call === 'pick' ? 'uploading' : 'idle' })
  })
})

describe('a failed upload', () => {
  it('keeps its picture and is logged', async () => {
    await sending('a', 'photo')

    await fail(0)
    expect(slots.get('a')).toEqual({ status: 'failed', pending: 'blob:photo-cut' })
    expect(readLog()).toEqual([networkError])
    expect(onStored).not.toHaveBeenCalled()
  })

  it.each([
    ['ends with the abort', () => fail(0, aborted)],
    ['answers all the same', () => answer(0)],
  ])('is one that takes over 120 s since it was sent, and stays so if the request %s', async (_, endRequest) => {
    const photo = pick('a', 'photo')
    await vi.advanceTimersByTimeAsync(300_000)
    await photo.ready()

    await vi.advanceTimersByTimeAsync(119_999)
    expect(slots.get('a').status).toBe('uploading')
    expect(requests[0].signal.aborted).toBe(false)

    await vi.advanceTimersByTimeAsync(1)
    expect(slots.get('a')).toEqual({ status: 'failed', pending: 'blob:photo-cut' })
    expect(requests[0].signal.aborted).toBe(true)
    expect(readLog()).toEqual([expect.objectContaining({ message: expect.stringContaining('120') })])

    await endRequest()
    expect(slots.get('a')).toEqual({ status: 'failed', pending: 'blob:photo-cut' })
    expect(onStored).not.toHaveBeenCalled()
  })
})

describe('retry', () => {
  it('sends the same files again, with the same picture', async () => {
    await failed('a', 'photo')

    slots.retry('a')
    expect(slots.get('a')).toEqual({ status: 'uploading', pending: 'blob:photo-cut' })
    expect(requests[1].images).toEqual(requests[0].images)
    expect(createdUrls).toEqual(['blob:photo-cut'])
    expect(revokedUrls).toEqual([])

    await answer(1)
    expect(onStored.mock.calls).toEqual([['a', storedImage('photo')]])
    expect(slots.get('a')).toEqual({ status: 'idle' })
  })

  it('has 120 s of its own, and can fail again', async () => {
    await sending('a', 'photo')
    await vi.advanceTimersByTimeAsync(100_000)
    await fail(0)
    slots.retry('a')
    readLog()

    await vi.advanceTimersByTimeAsync(119_999)
    expect(slots.get('a').status).toBe('uploading')

    await vi.advanceTimersByTimeAsync(1)
    expect(slots.get('a')).toEqual({ status: 'failed', pending: 'blob:photo-cut' })
    expect(readLog()).toHaveLength(1)
  })

  it('forgets that a damaged file was picked over the failed upload', async () => {
    await failed('a', 'photo')
    await pick('a', 'broken').fails()

    slots.retry('a')
    expect(slots.get('a')).toEqual({ status: 'uploading', pending: 'blob:photo-cut' })
  })

  it('leaves the request before it without a say', async () => {
    await sending('a', 'photo')
    await vi.advanceTimersByTimeAsync(120_000)
    slots.retry('a')
    readLog()

    await fail(0)
    expect(slots.get('a')).toEqual({ status: 'uploading', pending: 'blob:photo-cut' })
  })

  it.each<[string, () => unknown]>([
    ['unknown', () => {}],
    ['preparing its first file', () => pick('a', 'photo')],
    ['sending', () => sending('a', 'photo')],
    ['idle after a damaged file', () => pick('a', 'broken').fails()],
    ['preparing a file over an upload being sent', () => sending('a', 'photo').then(() => void pick('a', 'newer'))],
    ['preparing a file over a failed upload', () => failed('a', 'photo').then(() => void pick('a', 'newer'))],
  ])('does nothing when the slot is %s', async (_, reachState) => {
    await reachState()
    const before = slots.get('a')
    const sent = requests.length

    slots.retry('a')
    expect(slots.get('a')).toBe(before)
    expect(requests).toHaveLength(sent)
  })
})

describe('forget', () => {
  it('drops a file being prepared', async () => {
    const photo = pick('a', 'photo')

    slots.forget('a')
    expect(slots.get('a')).toEqual({ status: 'idle' })

    await photo.ready()
    expect(slots.get('a')).toEqual({ status: 'idle' })
    expect(requests).toHaveLength(0)
  })

  it.each([
    ['being sent', sending],
    ['that failed', failed],
  ])('drops an upload %s, its picture, and the file prepared to replace it', async (_, reachState) => {
    await reachState('a', 'photo')
    const newer = pick('a', 'newer')

    slots.forget('a')
    expect(slots.get('a')).toEqual({ status: 'idle' })
    expect(requests[0].signal.aborted).toBe(true)
    expect(revokedUrls).toEqual(['blob:photo-cut'])

    await newer.ready()
    expect(slots.get('a')).toEqual({ status: 'idle' })
    expect(requests).toHaveLength(1)
  })

  it.each([
    ['nothing', () => {}],
    ['an upload being sent', sending],
    ['a failed upload', failed],
  ])('forgets that the last file, picked over %s, was damaged', async (_, reachState) => {
    await reachState('a', 'photo')
    await pick('a', 'broken').fails()

    slots.forget('a')
    expect(slots.get('a')).toEqual({ status: 'idle' })
  })

  it('does not mix what the slot had with what is picked afterwards', async () => {
    const before = pick('a', 'before')
    slots.forget('a')
    const after = pick('a', 'after')

    await before.ready()
    expect(slots.get('a')).toEqual({ status: 'uploading' })
    expect(requests).toHaveLength(0)

    await after.ready()
    expect(slots.get('a')).toEqual({ status: 'uploading', pending: 'blob:after-cut' })
  })
})

describe('clear', () => {
  it('forgets every slot, and says so once they are all gone', async () => {
    const preparing = pick('a', 'one')
    await sending('b', 'two')
    await failed('c', 'three')
    const seen: string[][] = []
    slots.subscribe(() => seen.push(['a', 'b', 'c'].map((slot) => slots.get(slot).status)))

    slots.clear()
    expect(seen).toEqual([['idle', 'idle', 'idle']])
    expect(requests[0].signal.aborted).toBe(true)
    expect(revokedUrls.toSorted()).toEqual(['blob:three-cut', 'blob:two-cut'])

    await preparing.ready()
    expect(slots.get('a')).toEqual({ status: 'idle' })
  })

  it('leaves a store that can be used again', async () => {
    const listener = vi.fn()
    slots.subscribe(listener)
    slots.clear()
    listener.mockClear()

    await sending('a', 'photo')
    expect(listener).toHaveBeenCalled()

    await answer(0)
    expect(onStored.mock.calls).toEqual([['a', storedImage('photo')]])
  })
})

describe('store', () => {
  const area = { x: 0.1, y: 0.2, width: 0.5, height: 0.375 }
  /** A new cut of an image that is already stored: only the cut is a file. */
  const adjust = (name: string, area?: AreaShares) =>
    slots.store('a', { whole: 'https://older-whole', cut: new File([], `${name}-cut`), ...(area && { area }) })
  const adjustedImage = (name: string) => ({ default: 'https://older-whole', thumbnail: `https://${name}-cut` })

  it('sends only the new cut of a stored image, with its picture, and keeps the whole one', async () => {
    adjust('new', area)
    expect(slots.get('a')).toEqual({ status: 'uploading', pending: 'blob:new-cut' })
    expect(namesSent()).toEqual([['new-cut']])

    await answer(0)
    expect(onStored.mock.calls).toStrictEqual([['a', { ...adjustedImage('new'), area }]])
    expect(slots.get('a')).toEqual({ status: 'idle' })
  })

  it('sends both files when it has both', async () => {
    slots.store('a', { whole: new File([], 'photo-whole'), cut: new File([], 'photo-cut'), area })
    expect(namesSent()).toEqual([['photo-whole', 'photo-cut']])

    await answer(0)
    expect(onStored.mock.calls).toStrictEqual([['a', { ...storedImage('photo'), area }]])
  })

  it('does not name an area that nobody chose', async () => {
    adjust('new')
    await answer(0)
    await sending('b', 'photo')
    await answer(1)

    expect(onStored.mock.calls).toStrictEqual([
      ['a', adjustedImage('new')],
      ['b', storedImage('photo')],
    ])
  })

  it.each(['ready', 'fails'] as const)('drops a file still being prepared, however that ends: %s', async (end) => {
    const photo = pick('a', 'photo')

    adjust('new')
    expect(slots.get('a')).toEqual({ status: 'uploading', pending: 'blob:new-cut' })

    await photo[end]()
    expect(slots.get('a')).toEqual({ status: 'uploading', pending: 'blob:new-cut' })
    expect(namesSent()).toEqual([['new-cut']])

    await answer(0)
    expect(slots.get('a')).toEqual({ status: 'idle' })
  })

  it.each([
    ['being sent', sending],
    ['that failed', failed],
  ])('takes at once the place of an upload %s, and of the file prepared to replace it', async (_, reachState) => {
    await reachState('a', 'photo')
    const newer = pick('a', 'newer')

    adjust('new', area)
    expect(slots.get('a')).toEqual({ status: 'uploading', pending: 'blob:new-cut' })
    expect(requests[0].signal.aborted).toBe(true)
    expect(revokedUrls).toEqual(['blob:photo-cut'])

    await newer.ready()
    await answer(0)
    expect(slots.get('a')).toEqual({ status: 'uploading', pending: 'blob:new-cut' })
    expect(onStored).not.toHaveBeenCalled()

    await answer(1)
    expect(onStored.mock.calls).toStrictEqual([['a', { ...adjustedImage('new'), area }]])
  })

  it.each([
    ['nothing', () => {}],
    ['an upload being sent', sending],
    ['a failed upload', failed],
  ])('forgets that the last file, picked over %s, was damaged', async (_, reachState) => {
    await reachState('a', 'photo')
    await pick('a', 'broken').fails()

    adjust('new')
    expect(slots.get('a')).toEqual({ status: 'uploading', pending: 'blob:new-cut' })
  })

  it('keeps the cut that failed, and sends it again with its area', async () => {
    adjust('new', area)
    await fail(0)
    expect(readLog()).toEqual([networkError])
    expect(slots.get('a')).toEqual({ status: 'failed', pending: 'blob:new-cut' })
    expect(onStored).not.toHaveBeenCalled()

    slots.retry('a')
    expect(requests[1].images).toEqual(requests[0].images)
    expect(createdUrls).toEqual(['blob:new-cut'])

    await answer(1)
    expect(onStored.mock.calls).toStrictEqual([['a', { ...adjustedImage('new'), area }]])
  })

  it('gives up after 120 s', async () => {
    adjust('new')
    await vi.advanceTimersByTimeAsync(119_999)
    expect(slots.get('a').status).toBe('uploading')

    await vi.advanceTimersByTimeAsync(1)
    expect(slots.get('a')).toEqual({ status: 'failed', pending: 'blob:new-cut' })
    expect(requests[0].signal.aborted).toBe(true)
    expect(readLog()).toHaveLength(1)

    await answer(0)
    expect(onStored).not.toHaveBeenCalled()
  })

  it('goes on while a newer file is prepared, and is stored if it ends before', async () => {
    adjust('new', area)
    const newer = pick('a', 'newer')
    expect(slots.get('a')).toEqual({ status: 'uploading', pending: 'blob:new-cut' })
    expect(requests[0].signal.aborted).toBe(false)

    await answer(0)
    await newer.ready()
    await answer(1)
    expect(onStored.mock.calls).toStrictEqual([
      ['a', { ...adjustedImage('new'), area }],
      ['a', storedImage('newer')],
    ])
  })

  it.each([
    ['a newer file', () => sending('a', 'newer'), { status: 'uploading', pending: 'blob:newer-cut' }],
    ['another adjustment', () => adjust('newer'), { status: 'uploading', pending: 'blob:newer-cut' }],
    ['forget', () => slots.forget('a'), { status: 'idle' }],
    ['clear', () => slots.clear(), { status: 'idle' }],
  ])('is dropped, with its picture, by %s', async (_, moveOn, expected) => {
    adjust('new', area)

    await moveOn()
    expect(requests[0].signal.aborted).toBe(true)
    expect(revokedUrls).toEqual(['blob:new-cut'])

    await answer(0)
    expect(slots.get('a')).toEqual(expected)
    expect(onStored).not.toHaveBeenCalled()
  })
})

describe('a request that ends when the slot no longer waits for it', () => {
  const replaceIt = async () => {
    await sending('a', 'newer')
    return { status: 'uploading', pending: 'blob:newer-cut' }
  }
  const forgetIt = () => {
    slots.forget('a')
    return { status: 'idle' }
  }
  const clearAll = () => {
    slots.clear()
    return { status: 'idle' }
  }

  it.each([
    ['answers', 'a newer file', () => answer(0), replaceIt],
    ['answers', 'forget', () => answer(0), forgetIt],
    ['answers', 'clear', () => answer(0), clearAll],
    ['is aborted', 'a newer file', () => fail(0, aborted), replaceIt],
    ['is aborted', 'forget', () => fail(0, aborted), forgetIt],
    ['is aborted', 'clear', () => fail(0, aborted), clearAll],
    ['fails', 'a newer file', () => fail(0), replaceIt],
    ['fails', 'forget', () => fail(0), forgetIt],
    ['fails', 'clear', () => fail(0), clearAll],
  ])('changes nothing and is not logged: it %s after %s', async (_end, _event, endRequest, moveOn) => {
    await sending('a', 'photo')
    const expected = await moveOn()
    const listener = vi.fn()
    slots.subscribe(listener)

    await endRequest()
    expect(slots.get('a')).toEqual(expected)
    expect(listener).not.toHaveBeenCalled()
    expect(onStored).not.toHaveBeenCalled()
  })
})

describe('get', () => {
  it('answers one frozen idle slot for any id it does not know', () => {
    expect(slots.get(undefined)).toEqual({ status: 'idle' })
    expect(slots.get('unknown')).toBe(slots.get(undefined))
    expect(Object.isFrozen(slots.get(undefined))).toBe(true)
  })

  it('answers the same object until that slot changes', async () => {
    await sending('a', 'photo')
    const a = slots.get('a')

    await failed('b', 'other')
    slots.retry('b')
    slots.forget('b')
    expect(slots.get('a')).toBe(a)

    await fail(0)
    readLog()
    expect(slots.get('a')).not.toBe(a)
    expect(a).toEqual({ status: 'uploading', pending: 'blob:photo-cut' })
  })
})

describe('subscribe', () => {
  it('tells each change, once it is complete, until unsubscribed', async () => {
    const seen: string[] = []
    const unsubscribe = slots.subscribe(() => {
      const { status, pending } = slots.get('a')
      seen.push(`${status} ${pending ?? 'without a picture'}`)
    })

    await failed('a', 'photo')
    slots.retry('a')
    await answer(1)
    expect(seen).toEqual([
      'uploading without a picture',
      'uploading blob:photo-cut',
      'failed blob:photo-cut',
      'uploading blob:photo-cut',
      'idle without a picture',
    ])

    unsubscribe()
    pick('a', 'other')
    expect(seen).toHaveLength(5)
  })

  it('tells the others when one unsubscribes, and not the ones that subscribe meanwhile', () => {
    const newcomer = vi.fn()
    const unsubscribe = slots.subscribe(() => {
      unsubscribe()
      slots.subscribe(newcomer)
    })
    const last = vi.fn()
    slots.subscribe(last)

    pick('a', 'photo')
    expect(last).toHaveBeenCalledTimes(1)
    expect(newcomer).not.toHaveBeenCalled()
  })

  it('lets a listener call the store back', async () => {
    slots.subscribe(() => {
      if (slots.get('a').pending) slots.forget('a')
    })
    const last = vi.fn(() => slots.get('a').status)
    slots.subscribe(last)

    await sending('a', 'photo')
    expect(last).toHaveLastReturnedWith('idle')
    expect(requests[0].signal.aborted).toBe(true)
  })

  it('goes on when a listener throws, and logs it', async () => {
    const bug = new Error('The listener broke')
    const unsubscribe = slots.subscribe(() => {
      throw bug
    })
    const last = vi.fn()
    slots.subscribe(last)

    await sending('a', 'photo')
    await answer(0)
    expect(slots.get('a')).toEqual({ status: 'idle' })
    expect(last).toHaveBeenCalledTimes(3)
    expect(readLog()).toEqual([bug, bug, bug])
    unsubscribe()
  })
})
