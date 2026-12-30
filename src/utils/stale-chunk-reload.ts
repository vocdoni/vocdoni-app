const RELOADED_FOR_KEY = 'stale-chunk-reloaded-for'
const PROBE_TIMEOUT_MS = 5_000
// The old document runs until the new one commits; past this the reload did not happen (a cancelled beforeunload
// prompt), so the caller stops waiting.
const RELOAD_GRACE_MS = 10_000
// Long enough to stop a rollout alternating two builds from looping, short enough that a later rollout or rollback to
// an earlier build is not blocked.
const RELOAD_MEMORY_MS = 5 * 60_000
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

export const buildCommit = (doc: Pick<Document, 'querySelector'>) =>
  doc.querySelector<HTMLMetaElement>('meta[name="build-commit"]')?.content

type Reload = { build: string; at: number }

const isReload = (value: unknown): value is Reload => {
  const { build, at } = (value ?? {}) as Partial<Reload>
  return typeof build === 'string' && typeof at === 'number'
}

// An unreadable, tampered or older-format value counts as nothing reloaded yet.
const freshReloads = (raw: string | null, now: number): Reload[] => {
  try {
    const reloads: unknown = JSON.parse(raw ?? '[]')
    if (!Array.isArray(reloads) || !reloads.every(isReload)) return []
    return reloads.filter((reload) => now - reload.at < RELOAD_MEMORY_MS)
  } catch {
    return []
  }
}

/**
 * Reloads only when the server serves another build than this document's, at most once per served build within
 * RELOAD_MEMORY_MS, so a transient error or a rollout alternating two builds cannot loop. Settles when the caller
 * should show the error: at once, or after the reload failed to unload.
 */
export const reloadIntoNewBuild = async (win: Window = window): Promise<void> => {
  const href = win.location.href
  try {
    const response = await win.fetch(href, {
      cache: 'no-store',
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    })
    // No `response.ok` check: the build meta tag is the proof that our server answered.
    const latest = buildCommit(new DOMParser().parseFromString(await response.text(), 'text/html'))
    if (!latest || latest === buildCommit(win.document)) return
    // The user moved on during the probe: the page they are on now is not the one that failed, so keep its state.
    if (win.location.href !== href) return
    const now = Date.now()
    const reloaded = freshReloads(win.sessionStorage.getItem(RELOADED_FOR_KEY), now)
    if (reloaded.some((reload) => reload.build === latest)) return
    win.sessionStorage.setItem(RELOADED_FOR_KEY, JSON.stringify([...reloaded, { build: latest, at: now }]))
  } catch {
    return
  }
  win.location.reload()
  await new Promise((resolve) => setTimeout(resolve, RELOAD_GRACE_MS))
}
