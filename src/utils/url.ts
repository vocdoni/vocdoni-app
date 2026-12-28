/**
 * Appends a query parameter to an in-app path, preserving any params the path already carries.
 *
 * Concatenating `?key=value` onto a path is only safe when the path is known to be bare, and that
 * assumption breaks quietly: `/account/verify?type=x` + `?email=y` parses as a single `type` param
 * whose value is `x?email=y`, so the second parameter silently disappears rather than erroring.
 *
 * The fragment is split off first and put back last. A query written after `#` belongs to the
 * fragment, not to the query string, so appending naively to `/x#top` would produce `/x#top?email=y`
 * — a path whose parameter no server or router ever sees.
 */
export const withParam = (path: string, key: string, value: string): string => {
  // Indexes rather than `split`: only the *first* separator delimits, and everything after it stays
  // verbatim in the part it belongs to.
  const hashAt = path.indexOf('#')
  const hash = hashAt === -1 ? '' : path.slice(hashAt)
  const withoutHash = hashAt === -1 ? path : path.slice(0, hashAt)

  const queryAt = withoutHash.indexOf('?')
  const pathname = queryAt === -1 ? withoutHash : withoutHash.slice(0, queryAt)
  const params = new URLSearchParams(queryAt === -1 ? '' : withoutHash.slice(queryAt + 1))
  params.set(key, value)

  return `${pathname}?${params.toString()}${hash}`
}

/**
 * The address a link typed by hand should open, or undefined when it cannot be one.
 *
 * Without a scheme a browser reads `www.example.org` as a page of this app, so `https://` is added. Only http, https
 * and mailto links are allowed: `javascript:` and the like could run code for whoever clicks.
 */
export const normalizeLinkUrl = (typed: string): string | undefined => {
  // The field starts with `https://`, so a pasted address or email often ends up behind a second scheme
  const url = typed.trim().replace(/^https?:\/\/(?=https?:\/\/|mailto:|[^\s@/\\:?#]+@[^\s@/]+$)/i, '')
  if (!url || /\s/.test(url)) return undefined

  // Several recipients may be listed, and the query may hold more addresses (`?cc=`)
  if (/^mailto:/i.test(url))
    return /^mailto:[^@?,]+@[^@?,]+(?:,[^@?,]+@[^@?,]+)*(?:\?.*)?$/i.test(url) ? url : undefined
  if (/^[^\s@/\\:?#]+@[^\s@/]+$/.test(url)) return `mailto:${url}`

  // `example.org:8080` is a host with its port, not a scheme
  const hasOtherScheme = /^[a-z][a-z\d+.-]*:(?!\d+(?:[/?#]|$))/i.test(url) && !/^https?:\/\//i.test(url)
  if (hasOtherScheme || /^[/\\.?#]/.test(url)) return undefined

  const address = /^https?:\/\//i.test(url) ? url : `https://${url}`
  try {
    return /[^.]\.[^.]/.test(new URL(address).hostname) ? address : undefined
  } catch {
    return undefined
  }
}

// safeAppPath returns path when it is a same-origin, root-relative app path, else fallback, so a
// stored redirect target can never send the user off-site ("//host" and "/\host" are not paths).
export const safeAppPath = (path: string | null | undefined, fallback: string): string => {
  if (!path || !path.startsWith('/') || path[1] === '/' || path[1] === '\\') return fallback
  try {
    return new URL(path, window.location.origin).origin === window.location.origin ? path : fallback
  } catch {
    return fallback
  }
}
