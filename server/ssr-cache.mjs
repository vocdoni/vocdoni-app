import { LRUCache } from 'lru-cache'

// ---------------------------------------------------------------------------
// TTL constants (milliseconds)
// ---------------------------------------------------------------------------
const TTL_ORGANIZATION = 5 * 60 * 1000 // 5 minutes — profile data changes rarely
const TTL_PROCESSES = 1 * 60 * 1000 // 1 minute  — vote counts / status change frequently
const TTL_DEFAULT = 2 * 60 * 1000 // 2 minutes  — defensive fallback

// Matches /<lang>/organization/<addr>  and  /<lang>/processes/<id>
// Accepts two-letter and hyphenated BCP-47 locale prefixes used by the app (e.g. en, pt-br).
const CACHEABLE_PATTERN = /^\/[a-z]{2}(?:-[a-z]{2})?\/(organization|processes)\/[^/]+$/

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Strips a single trailing slash from a pathname (leaves '/' unchanged).
 * Used to normalise /path/ and /path to the same cache key.
 * @param {string} pathname
 * @returns {string}
 */
function normalizePath(pathname) {
  return pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname
}

// ---------------------------------------------------------------------------
// Public helpers (exported for testing)
// ---------------------------------------------------------------------------

/**
 * Returns the TTL in milliseconds for a pathname, or null if not cacheable.
 * @param {string} pathname
 * @returns {number | null}
 */
export function getTtl(pathname) {
  const match = CACHEABLE_PATTERN.exec(normalizePath(pathname))
  if (!match) return null
  if (match[1] === 'organization') return TTL_ORGANIZATION
  if (match[1] === 'processes') return TTL_PROCESSES
  return TTL_DEFAULT
}

/**
 * Returns the cache key for a pathname, or null if the route is not cacheable.
 * Uses pathname only (no query string) because SSR pages do not use query
 * params for content differentiation.
 *
 * An optional origin prefix (e.g. 'https://example.com') scopes the key so
 * that path-identical routes for different domains never collide in the LRU
 * store, preventing cross-domain cache poisoning.
 *
 * @param {string} pathname
 * @param {string} [origin=''] - Effective origin prefix (empty → path-only key)
 * @returns {string | null}
 */
export function getCacheKey(pathname, origin = '') {
  const normalized = normalizePath(pathname)
  return CACHEABLE_PATTERN.test(normalized) ? `${origin}${normalized}` : null
}

// ---------------------------------------------------------------------------
// LRU cache instance
// Exported so tests can call ssrCache.clear() between runs.
// ---------------------------------------------------------------------------
export const ssrCache = new LRUCache({
  max: 500, // max number of cached pages
  maxSize: 50 * 1024 * 1024, // 50 MB hard cap
  sizeCalculation: (entry) => Math.max(1, Buffer.byteLength(entry.body, 'utf8')),
  ttl: TTL_DEFAULT, // default TTL; per-entry TTL is set on cache.set()
  // Use Date.now() so vi.useFakeTimers() works in tests.
  // ttlResolution:0 disables the cachedNow debounce so each staleness check
  // calls Date.now() directly — required for accurate fake-timer advancement.
  perf: { now: () => Date.now() },
  ttlResolution: 0,
})

// In-flight map: cacheKey → Promise<CacheEntry | null>
// Prevents multiple concurrent requests from each triggering a full render.
const inflight = new Map()

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Call Vike's renderPage and return a plain cache-friendly entry object.
 * Returns null when httpResponse is absent (Vike defers to next middleware).
 *
 * @param {import('express').Request} req
 * @param {Function} renderPage
 * @param {Record<string, unknown>} extraContext  Additional pageContext fields (e.g. _reqDev in dev mode)
 * @returns {Promise<{ body: string, statusCode: number, headers: [string, string][] } | null>}
 */
async function renderToEntry(req, renderPage, extraContext = {}) {
  const pageContext = await renderPage({
    urlOriginal: req.originalUrl,
    headersOriginal: req.headers,
    ...extraContext,
  })
  const { httpResponse } = pageContext
  if (!httpResponse) return null
  const body = await httpResponse.getBody()
  return {
    body,
    statusCode: httpResponse.statusCode,
    headers: [...httpResponse.headers],
  }
}

/**
 * Write a cache entry to the Express response.
 * Handles both GET (sends body) and HEAD (headers only).
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {{ body: string, statusCode: number, headers: [string, string][] }} entry
 */
function sendEntry(req, res, entry) {
  for (const [name, value] of entry.headers) {
    res.setHeader(name, value)
  }
  res.status(entry.statusCode)
  if (req.method === 'HEAD') {
    res.end()
  } else {
    res.send(entry.body)
  }
}

// ---------------------------------------------------------------------------
// Origin helper
// ---------------------------------------------------------------------------

// Same host shape src/pages/shared/publicOrigin.ts accepts; anything else is never echoed into URLs.
const FORWARDED_HOST_PATTERN = /^[a-zA-Z0-9.-]+(:\d+)?$/
const FORWARDED_PROTOS = ['http', 'https']

/**
 * Derives the effective origin from the request, mirroring resolvePublicOrigin
 * in src/pages/shared/publicPageData.ts.
 *
 * Used to scope cache keys so that path-identical routes for different domains
 * never collide in the LRU store.
 *
 * @param {import('express').Request} req
 * @returns {string}
 */
export function getEffectiveOrigin(req) {
  const configured = process.env.APP_URL?.trim()
  if (configured) {
    try {
      return new URL(configured).origin
    } catch {
      // fall through to header-based derivation
    }
  }
  const trustProxy = process.env.TRUST_PROXY === 'true'
  const rawHost = (trustProxy ? req.headers['x-forwarded-host'] : undefined) || req.headers['host']
  if (!rawHost) return ''
  const host = String(rawHost).split(',')[0].trim()
  if (!FORWARDED_HOST_PATTERN.test(host)) return ''
  const forwardedProto = trustProxy
    ? String(req.headers['x-forwarded-proto'] || '')
        .split(',')[0]
        .trim()
        .toLowerCase()
    : ''
  const defaultProto = host.startsWith('localhost') ? 'http' : 'https'
  const proto = FORWARDED_PROTOS.includes(forwardedProto) ? forwardedProto : defaultProto
  return `${proto}://${host}`
}

// ---------------------------------------------------------------------------
// Middleware factory
// ---------------------------------------------------------------------------

/**
 * Returns an Express middleware that caches Vike SSR responses in production.
 *
 * Behaviour:
 *  - Dev mode (isProduction=false): cache is bypassed entirely; renders on every request.
 *  - Non-cacheable routes: rendered and sent without touching the cache.
 *  - Cache MISS: renders, stores 200 responses, adds X-SSR-Cache: MISS header.
 *  - Cache HIT: responds from memory, adds X-SSR-Cache: HIT header.
 *  - In-flight: concurrent requests for the same uncached URL share one render
 *    Promise and receive X-SSR-Cache: COALESCED header.
 *  - 4xx / 5xx: rendered and sent but never stored in cache.
 *
 * With cache=false every production request renders, as in dev.
 *
 * @param {{ renderPage: Function, getViteServer: () => any, isProduction: boolean, cache?: boolean }} options
 * @returns {import('express').RequestHandler}
 */
export function createSsrCacheMiddleware({ renderPage, getViteServer, isProduction, cache = true }) {
  return async (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next()

    // _reqDev is a Vike dev-mode signal; never sent in production.
    const extraContext = isProduction ? {} : { _reqDev: req }

    try {
      // ----------------------------------------------------------------
      // Dev mode: skip all caching, render directly
      // ----------------------------------------------------------------
      if (!isProduction) {
        const entry = await renderToEntry(req, renderPage, extraContext)
        if (!entry) return next()
        sendEntry(req, res, entry)
        return
      }

      // ----------------------------------------------------------------
      // Production: determine whether this route is cacheable
      // ----------------------------------------------------------------
      const cacheKey = cache ? getCacheKey(req.path, getEffectiveOrigin(req)) : null

      if (!cacheKey) {
        // SPA catch-all, other non-SSR route, or cache switched off — render without caching
        const entry = await renderToEntry(req, renderPage, extraContext)
        if (!entry) return next()
        sendEntry(req, res, entry)
        return
      }

      // ----------------------------------------------------------------
      // Check LRU cache
      // ----------------------------------------------------------------
      const cached = ssrCache.get(cacheKey)
      if (cached) {
        res.setHeader('X-SSR-Cache', 'HIT')
        sendEntry(req, res, cached)
        return
      }

      // ----------------------------------------------------------------
      // In-flight deduplication (thundering herd prevention)
      // ----------------------------------------------------------------
      if (inflight.has(cacheKey)) {
        const entry = await inflight.get(cacheKey)
        if (!entry) return next()
        res.setHeader('X-SSR-Cache', 'COALESCED')
        sendEntry(req, res, entry)
        return
      }

      // ----------------------------------------------------------------
      // Cache miss — render, store, respond
      // ----------------------------------------------------------------
      const renderPromise = renderToEntry(req, renderPage, extraContext)
      inflight.set(cacheKey, renderPromise)

      try {
        const entry = await renderPromise
        if (!entry) {
          return next()
        }
        res.setHeader('X-SSR-Cache', 'MISS')
        if (entry.statusCode === 200) {
          ssrCache.set(cacheKey, entry, { ttl: getTtl(req.path) })
        }
        sendEntry(req, res, entry)
      } finally {
        inflight.delete(cacheKey)
      }
    } catch (error) {
      const viteServer = getViteServer()
      if (viteServer) viteServer.ssrFixStacktrace(error)
      next(error)
    }
  }
}
