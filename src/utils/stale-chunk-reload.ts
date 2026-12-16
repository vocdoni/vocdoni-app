const RELOADED_FOR_KEY = 'stale-chunk-reloaded-for'
const PROBE_TIMEOUT_MS = 5_000
// The old document runs until the new one commits; past this the reload did not happen (a cancelled beforeunload
// prompt), so the caller stops waiting.
const RELOAD_GRACE_MS = 10_000
// Vike's isFetchError browser fetch messages (not its module-resolution ones) plus Vite's preloaded-dependency error.
// An evaluation error keeps its own message.
const CHUNK_FETCH_ERRORS = [
  'failed to fetch dynamically imported module',
  'error loading dynamically imported module',
  'importing a module script failed',
  'unable to preload css',
]

export const isChunkFetchError = (error: unknown): error is Error =>
  error instanceof Error && CHUNK_FETCH_ERRORS.some((fragment) => error.message.toLowerCase().includes(fragment))

const buildCommit = (doc: Pick<Document, 'querySelector'>) =>
  doc.querySelector<HTMLMetaElement>('meta[name="build-commit"]')?.content

// An unreadable or tampered value counts as nothing reloaded yet.
const reloadedBuilds = (raw: string | null): string[] => {
  try {
    const builds: unknown = JSON.parse(raw ?? '[]')
    return Array.isArray(builds) ? builds : []
  } catch {
    return []
  }
}

/**
 * Reloads only when the server serves another build than this document's, once per served build, so a network
 * failure, a transient error or a rollout alternating two builds cannot loop. Settles when the caller should show
 * the error: at once without a reload, or after the reload failed to unload.
 */
export const reloadIntoNewBuild = async (win: Window = window): Promise<void> => {
  try {
    const response = await win.fetch(win.location.href, {
      cache: 'no-store',
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    })
    // No `response.ok` check: the build meta tag is the proof that our server answered.
    const latest = buildCommit(new DOMParser().parseFromString(await response.text(), 'text/html'))
    if (!latest || latest === buildCommit(win.document)) return
    const reloaded = reloadedBuilds(win.sessionStorage.getItem(RELOADED_FOR_KEY))
    if (reloaded.includes(latest)) return
    win.sessionStorage.setItem(RELOADED_FOR_KEY, JSON.stringify([...reloaded, latest]))
  } catch {
    return
  }
  win.location.reload()
  await new Promise((resolve) => setTimeout(resolve, RELOAD_GRACE_MS))
}
