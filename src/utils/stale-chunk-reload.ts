export const STALE_CHUNK_RELOAD_KEY = 'stale-chunk-reload-at'
// A second failure inside this window means the reload did not help: leave it to the route's error page.
export const STALE_CHUNK_RELOAD_WINDOW_MS = 60_000

let prefetchesInFlight = 0

// Vite dispatches `vite:preloadError` before the caller can catch, so a background prefetch must opt out here.
export const withoutStaleChunkReload = async <T>(load: () => Promise<T> | T): Promise<T> => {
  prefetchesInFlight++
  try {
    return await load()
  } finally {
    prefetchesInFlight--
  }
}

// Reloads at most once per window; never offline or without sessionStorage, which is the loop guard.
export const reloadForStaleChunk = (win: Window = window) => {
  if (win.navigator.onLine === false) return
  try {
    const last = Number(win.sessionStorage.getItem(STALE_CHUNK_RELOAD_KEY) ?? 0)
    if (Date.now() - last < STALE_CHUNK_RELOAD_WINDOW_MS) return
    win.sessionStorage.setItem(STALE_CHUNK_RELOAD_KEY, String(Date.now()))
  } catch {
    return
  }
  win.location.reload()
}

/**
 * Each deploy removes the previous build's chunks, so a tab opened before it fails to load the next page's code.
 * Vite reports that as `vite:preloadError`; reload once so the tab picks up the new build. The error still
 * propagates (no preventDefault), so the error page shows if the reload is skipped and PostHog keeps counting it.
 */
export const installStaleChunkReload = (win: Window = window) => {
  const onPreloadError = () => {
    if (prefetchesInFlight > 0) return
    reloadForStaleChunk(win)
  }

  win.addEventListener('vite:preloadError', onPreloadError)
  return () => win.removeEventListener('vite:preloadError', onPreloadError)
}
