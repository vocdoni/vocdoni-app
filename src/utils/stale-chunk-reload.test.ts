import { isChunkFetchError, reloadIntoNewBuild } from './stale-chunk-reload'

const PAGE_URL = 'https://app.test/assets/page-abc.js'
const PAGE_HREF = 'https://app.test/admin'

const htmlWithBuild = (build: string | null) =>
  `<html><head>${build === null ? '' : `<meta name="build-commit" content="${build}" />`}</head></html>`

// `page.build` is the build of the open document, `server.served` the build the server answers with.
const fakeWindow = ({ current = 'build-1' }: { current?: string | null } = {}) => {
  const storage = new Map<string, string>()
  const reload = vi.fn()
  const server = { served: 'build-1' as string | null }
  const page = { build: current }
  const fetch = vi.fn(async () => ({ text: async () => htmlWithBuild(server.served) }))
  const win = {
    fetch,
    document: { querySelector: () => (page.build === null ? null : { content: page.build }) },
    sessionStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    },
    location: { href: PAGE_HREF, reload },
  } as unknown as Window
  return { win, reload, fetch, server, page }
}

describe('isChunkFetchError', () => {
  it.each([
    `Failed to fetch dynamically imported module: ${PAGE_URL}`,
    `error loading dynamically imported module: ${PAGE_URL}`,
    'Importing a module script failed.',
    `Unable to preload CSS for /assets/x.css`,
  ])('is true for the fetch error "%s"', (message) => {
    expect(isChunkFetchError(new Error(message))).toBe(true)
  })

  it('is false for an error that is not a chunk fetch, or for a rejection that is not an Error', () => {
    expect(isChunkFetchError(new Error('boom'))).toBe(false)
    expect(isChunkFetchError(`Failed to fetch dynamically imported module: ${PAGE_URL}`)).toBe(false)
  })
})

describe('reloadIntoNewBuild', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('reloads once when the server serves another build, and settles after the grace period', async () => {
    const { win, reload, fetch, server } = fakeWindow()
    server.served = 'build-2'
    let settled = false

    const done = reloadIntoNewBuild(win).then(() => {
      settled = true
    })
    await vi.advanceTimersByTimeAsync(1)

    expect(fetch).toHaveBeenCalledWith(PAGE_HREF, { cache: 'no-store', signal: expect.any(AbortSignal) })
    expect(reload).toHaveBeenCalledTimes(1)
    expect(settled).toBe(false)

    await vi.advanceTimersByTimeAsync(10_000)
    await done

    expect(settled).toBe(true)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('does not reload, and settles at once, when the server serves this document build', async () => {
    const { win, reload } = fakeWindow({ current: 'build-1' })

    await reloadIntoNewBuild(win)

    expect(reload).not.toHaveBeenCalled()
  })

  it('does not reload for an unknown build on both sides', async () => {
    const { win, reload, server } = fakeWindow({ current: 'unknown' })
    server.served = 'unknown'

    await reloadIntoNewBuild(win)

    expect(reload).not.toHaveBeenCalled()
  })

  it('does not reload, and settles at once, when the probe fails', async () => {
    const { win, reload, fetch, server } = fakeWindow()
    server.served = 'build-2'
    fetch.mockRejectedValueOnce(new TypeError('Failed to fetch'))

    await reloadIntoNewBuild(win)

    expect(reload).not.toHaveBeenCalled()
  })

  it('does not reload, and settles at once, when the response has no build meta', async () => {
    const { win, reload, server } = fakeWindow()
    server.served = null

    await reloadIntoNewBuild(win)

    expect(reload).not.toHaveBeenCalled()
  })

  it('does not reload, and settles at once, when sessionStorage is unavailable', async () => {
    const { win, reload, server } = fakeWindow()
    server.served = 'build-2'
    Object.defineProperty(win, 'sessionStorage', {
      get: () => {
        throw new Error('denied')
      },
    })

    await reloadIntoNewBuild(win)

    expect(reload).not.toHaveBeenCalled()
  })

  it('does not reload twice for the same target build', async () => {
    const { win, reload, server } = fakeWindow()
    server.served = 'build-2'

    const first = reloadIntoNewBuild(win)
    await vi.advanceTimersByTimeAsync(10_000)
    await first
    await reloadIntoNewBuild(win)

    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('reloads at most once per served build while two builds alternate during a rollout', async () => {
    const { win, reload, server, page } = fakeWindow({ current: 'build-1' })
    server.served = 'build-2'

    const first = reloadIntoNewBuild(win)
    await vi.advanceTimersByTimeAsync(10_000)
    await first

    page.build = 'build-2'
    server.served = 'build-1'
    const second = reloadIntoNewBuild(win)
    await vi.advanceTimersByTimeAsync(10_000)
    await second

    page.build = 'build-1'
    server.served = 'build-2'
    await reloadIntoNewBuild(win)

    expect(reload).toHaveBeenCalledTimes(2)
  })

  it('reloads only once the server moves on from the document build', async () => {
    const { win, reload, server } = fakeWindow({ current: 'build-1' })

    await reloadIntoNewBuild(win)
    expect(reload).not.toHaveBeenCalled()

    server.served = 'build-2'
    const done = reloadIntoNewBuild(win)
    await vi.advanceTimersByTimeAsync(10_000)
    await done

    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('reloads again into a build whose reload is older than five minutes', async () => {
    const { win, reload, server } = fakeWindow()
    server.served = 'build-2'
    const first = reloadIntoNewBuild(win)
    await vi.advanceTimersByTimeAsync(10_000)
    await first

    await reloadIntoNewBuild(win)
    expect(reload).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(5 * 60_000)
    const later = reloadIntoNewBuild(win)
    await vi.advanceTimersByTimeAsync(10_000)
    await later

    expect(reload).toHaveBeenCalledTimes(2)
  })

  it('does not reload, nor record the build, when the user navigates during the probe', async () => {
    const { win, reload, fetch, server } = fakeWindow()
    server.served = 'build-2'
    let respond: (response: { text: () => Promise<string> }) => void = () => undefined
    fetch.mockImplementationOnce(() => new Promise((resolve) => (respond = resolve)))

    const probe = reloadIntoNewBuild(win)
    win.location.href = 'https://app.test/elsewhere'
    respond({ text: async () => htmlWithBuild('build-2') })
    await vi.advanceTimersByTimeAsync(10_000)
    await probe

    expect(reload).not.toHaveBeenCalled()

    win.location.href = PAGE_HREF
    const back = reloadIntoNewBuild(win)
    await vi.advanceTimersByTimeAsync(10_000)
    await back

    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('counts a legacy plain-string list in sessionStorage as nothing reloaded yet', async () => {
    const { win, reload, server } = fakeWindow()
    server.served = 'build-2'
    win.sessionStorage.setItem('stale-chunk-reloaded-for', '["build-2"]')

    const done = reloadIntoNewBuild(win)
    await vi.advanceTimersByTimeAsync(10_000)
    await done

    expect(reload).toHaveBeenCalledTimes(1)
  })
})
