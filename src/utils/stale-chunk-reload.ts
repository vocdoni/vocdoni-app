const STALE_CHUNK_RELOAD_KEY = 'stale-chunk-reloads'
// Vike's isFetchError browser fetch messages (not its module-resolution ones) plus Vite's preloaded-dependency error.
// An evaluation error keeps its own message.
const CHUNK_FETCH_ERRORS = [
  'failed to fetch dynamically imported module',
  'error loading dynamically imported module',
  'importing a module script failed',
  'unable to preload css',
]

const isChunkFetchError = (error: unknown): error is Error =>
  error instanceof Error && CHUNK_FETCH_ERRORS.some((fragment) => error.message.toLowerCase().includes(fragment))

/**
 * Keyed on the running build and the error message, so each new build reloads once and a failure that survives
 * the reload reaches the error page. Returns true only when it called `location.reload()`.
 */
export const reloadForStaleChunk = (error: unknown, win: Window = window): boolean => {
  if (!isChunkFetchError(error) || win.navigator.onLine === false) return false
  const key = `${__BUILD_ID__} ${error.message}`
  try {
    const failures = JSON.parse(win.sessionStorage.getItem(STALE_CHUNK_RELOAD_KEY) ?? '[]') as string[]
    if (failures.includes(key)) return false
    win.sessionStorage.setItem(STALE_CHUNK_RELOAD_KEY, JSON.stringify([...failures, key]))
  } catch {
    return false
  }
  win.location.reload()
  return true
}
