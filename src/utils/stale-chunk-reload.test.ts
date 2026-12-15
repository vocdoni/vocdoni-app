import { reloadForStaleChunk } from './stale-chunk-reload'

const PAGE_URL = 'https://app.test/assets/page-abc.js'
const CSS_URL = '/assets/x.css'

const fakeWindow = ({ onLine = true }: { onLine?: boolean } = {}) => {
  const storage = new Map<string, string>()
  const reload = vi.fn()
  let build = 'build-1'
  const win = {
    navigator: { onLine },
    document: { querySelector: () => ({ content: build }) },
    sessionStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    },
    location: { reload },
  } as unknown as Window
  return { win, reload, deploy: (next: string) => (build = next) }
}

describe('reloadForStaleChunk', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it.each([
    `Failed to fetch dynamically imported module: ${PAGE_URL}`,
    `error loading dynamically imported module: ${PAGE_URL}`,
    'Importing a module script failed.',
    `Unable to preload CSS for ${CSS_URL}`,
  ])('reloads once for the fetch error "%s"', (message) => {
    const { win, reload } = fakeWindow()

    expect(reloadForStaleChunk(new Error(message), win)).toBe(true)

    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('does not reload for an error that is not a chunk fetch', () => {
    const { win, reload } = fakeWindow()

    expect(reloadForStaleChunk(new Error('boom'), win)).toBe(false)

    expect(reload).not.toHaveBeenCalled()
  })

  it('does not reload for a rejection that is not an Error', () => {
    const { win, reload } = fakeWindow()

    expect(reloadForStaleChunk(`Failed to fetch dynamically imported module: ${PAGE_URL}`, win)).toBe(false)

    expect(reload).not.toHaveBeenCalled()
  })

  it('does not reload again for the same failure, even after a minute', () => {
    vi.useFakeTimers()
    const { win, reload } = fakeWindow()
    const error = new Error(`Failed to fetch dynamically imported module: ${PAGE_URL}`)

    reloadForStaleChunk(error, win)
    vi.advanceTimersByTime(61_000)

    expect(reloadForStaleChunk(error, win)).toBe(false)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('reloads again for a different chunk, but not when the first one fails again', () => {
    const { win, reload } = fakeWindow()
    const first = new Error(`Failed to fetch dynamically imported module: ${PAGE_URL}`)
    const second = new Error('Failed to fetch dynamically imported module: https://app.test/assets/other-def.js')

    reloadForStaleChunk(first, win)
    reloadForStaleChunk(second, win)
    reloadForStaleChunk(first, win)

    expect(reload).toHaveBeenCalledTimes(2)
  })

  it('reloads once per build for a Safari message that carries no chunk URL', () => {
    const { win, reload, deploy } = fakeWindow()
    const error = new Error('Importing a module script failed.')

    reloadForStaleChunk(error, win)
    reloadForStaleChunk(error, win)
    expect(reload).toHaveBeenCalledTimes(1)

    deploy('build-2')
    reloadForStaleChunk(error, win)

    expect(reload).toHaveBeenCalledTimes(2)
  })

  it('does not reload while offline', () => {
    const { win, reload } = fakeWindow({ onLine: false })

    expect(reloadForStaleChunk(new Error(`Failed to fetch dynamically imported module: ${PAGE_URL}`), win)).toBe(false)

    expect(reload).not.toHaveBeenCalled()
  })

  it('does not reload when sessionStorage is unavailable, since nothing would stop a loop', () => {
    const { win, reload } = fakeWindow()
    Object.defineProperty(win, 'sessionStorage', {
      get: () => {
        throw new Error('denied')
      },
    })

    expect(reloadForStaleChunk(new Error(`Failed to fetch dynamically imported module: ${PAGE_URL}`), win)).toBe(false)

    expect(reload).not.toHaveBeenCalled()
  })
})
