const STALE_CHUNK_RELOAD_KEY = 'stale-chunk-reloads'
// Mirrors Vike's isFetchError plus Vite's preloaded-dependency error; an evaluation error keeps its own message.
const CHUNK_FETCH_ERRORS = [
  'failed to fetch dynamically imported module',
  'error loading dynamically imported module',
  'importing a module script failed',
  'error resolving module specifier',
  'failed to resolve module',
  'unable to preload css',
]

const isChunkFetchError = (error: unknown): error is Error =>
  error instanceof Error && CHUNK_FETCH_ERRORS.some((fragment) => error.message.toLowerCase().includes(fragment))

/**
 * Each deploy removes the previous build's chunks, so a tab opened before it fails to fetch the next page's code.
 * Keyed on the error message, which carries the chunk URL except in Safari, so a new build reloads once and a
 * still-broken one reaches the error page.
 */
export const reloadForStaleChunk = (error: unknown, win: Window = window) => {
  if (!isChunkFetchError(error) || win.navigator.onLine === false) return
  try {
    const failures = JSON.parse(win.sessionStorage.getItem(STALE_CHUNK_RELOAD_KEY) ?? '[]') as string[]
    if (failures.includes(error.message)) return
    win.sessionStorage.setItem(STALE_CHUNK_RELOAD_KEY, JSON.stringify([...failures, error.message]))
  } catch {
    return
  }
  win.location.reload()
}
