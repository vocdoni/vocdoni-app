/**
 * What the voter page does with a verification result: whether the vote may be cast, and
 * which source each displayed image is rendered from. Pure, so the policy is testable on
 * its own.
 *
 * The chain cannot tell what the voter's screen showed, so the client enforces it: a vote is
 * only cast once the ballot shown matches what the organizer committed.
 */
import type { MediaVerification, ProcessVerification, UnverifiableReason } from './verify'

/**
 * `pending` while the check runs, `blocked` when the ballot shown is not the committed one,
 * `unverified` when it could not be checked (a failed fetch or check), which a retry may clear,
 * and `uncheckable` when part of it can never be checked here (too large, or an unreadable URL).
 */
export type VoteGate = 'allowed' | 'pending' | 'blocked' | 'unverified' | 'uncheckable'

/** Causes a retry cannot clear: only the organizer can, by publishing the content differently. */
const PERMANENT_REASONS: UnverifiableReason[] = ['unsupported-url', 'too-large']

export type VoteGateInput = {
  /** False when there is nothing to check (no published question) or no way to (no WebCrypto). */
  enabled: boolean
  pending: boolean
  failed: boolean
  data?: ProcessVerification
}

export const voteGate = ({ enabled, pending, failed, data }: VoteGateInput): VoteGate => {
  if (!enabled) return 'allowed'
  if (pending) return 'pending'
  if (failed || !data) return 'unverified'
  // Published before the chain committed any hash: there is nothing to hold the page to.
  if (data.status === 'no-hash') return 'allowed'
  if (data.status === 'mismatch') return 'blocked'
  // A committed document that could not be fetched or checked leaves the shown ballot
  // unverified. It is served by the same server as the ballot itself, so this adds no new
  // availability dependency.
  const documents = data.process.reason === 'no-parent' ? data.documents : [data.process, ...data.documents]
  // A committed image that could not be fetched and hashed would be shown unverified, or not
  // at all: the voter would not be voting on the committed ballot.
  const unchecked = [
    ...documents.filter((document) => document.status === 'unverifiable'),
    ...data.media.filter((medium) => medium.committed && medium.status !== 'verified'),
  ]
  if (!unchecked.length) return 'allowed'
  return unchecked.some((entry) => entry.reason && PERMANENT_REASONS.includes(entry.reason))
    ? 'uncheckable'
    : 'unverified'
}

export type MediaSourceInput = {
  /** False when the check does not run (no WebCrypto): images then load from their URL once mounted. */
  enabled: boolean
  /**
   * Rendering on the client after mount. The server and the first client render show no committed
   * image, so the server never loads one from its URL and hydration matches.
   */
  mounted: boolean
  /**
   * The process was published with a parent election. Until the check says otherwise, its
   * images are assumed committed and are not shown.
   */
  hasParent: boolean
  data?: ProcessVerification
  /** Object URLs of the verified bytes, keyed by the image URL as displayed. */
  blobUrls: Record<string, string>
}

/**
 * The `src` an image is rendered from. A committed image is only ever shown from the bytes
 * that were hashed (an object URL), never by asking the original URL again, so the voter
 * cannot see different bytes than the verified ones; until those exist it is not shown.
 * Images nothing commits (no parent election, or an election without a metadata hash) are
 * not covered and keep their original URL.
 */
export const resolveMediaSrc = (
  url: string | undefined,
  { enabled, mounted, hasParent, data, blobUrls }: MediaSourceInput
) => {
  if (!url) return undefined
  if (!enabled && mounted) return url
  if (blobUrls[url]) return blobUrls[url]
  const medium = data?.media.find((entry) => entry.url === url)
  if (medium) return medium.committed ? undefined : url
  if (data?.status === 'no-hash') return url
  // Not checked (yet): a process with a parent election commits its images.
  return hasParent ? undefined : url
}

const ascii = (view: Uint8Array, start: number, end: number) => String.fromCharCode(...view.subarray(start, end))

/** What may precede an SVG root: whitespace, the XML prolog, comments and a DOCTYPE (internal subset included). */
const SVG_PREAMBLE = /^(?:\s|<\?xml[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE[^[>]*(?:\[[\s\S]*?\])?\s*>)*/i

const startsWith = (view: Uint8Array, signature: number[]) =>
  view.length >= signature.length && signature.every((byte, i) => view[i] === byte)

/**
 * The raster image type named by the bytes' signature, or SVG by its markup; undefined for
 * anything else. Only these signatures are trusted to give a blob a type.
 */
export const imageMimeType = (bytes: ArrayBuffer): string | undefined => {
  const view = new Uint8Array(bytes)
  if (startsWith(view, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png'
  if (startsWith(view, [0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (/^GIF8[79]a$/.test(ascii(view, 0, 6))) return 'image/gif'
  if (ascii(view, 0, 4) === 'RIFF' && ascii(view, 8, 12) === 'WEBP') return 'image/webp'
  if (ascii(view, 4, 8) === 'ftyp' && /^avi[fs]$/.test(ascii(view, 8, 12))) return 'image/avif'
  // Long license comments come first in many SVGs, so the root is looked for past them.
  const head = new TextDecoder()
    .decode(view.subarray(0, 64 * 1024))
    .replace(/^\uFEFF/, '')
    .replace(SVG_PREAMBLE, '')
  if (/^<svg[\s>]/i.test(head)) return 'image/svg+xml'
  return undefined
}

const RASTER_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif'])

const dataUrl = (bytes: ArrayBuffer, type: string) => {
  const view = new Uint8Array(bytes)
  let binary = ''
  for (let i = 0; i < view.length; i += 0x8000) binary += String.fromCharCode(...view.subarray(i, i + 0x8000))
  return `data:${type};base64,${btoa(binary)}`
}

/**
 * Creates one URL per verified image from its hashed bytes. Only a recognised raster image
 * gets a same-origin blob: URL, typed; opened on its own, anything else there (SVG, HTML)
 * would run its scripts as the app, so it gets an opaque-origin data: URL instead.
 */
export const createBlobUrls = (
  media: MediaVerification[],
  createObjectURL: (blob: Blob) => string = (blob) => URL.createObjectURL(blob)
): Record<string, string> => {
  const urls: Record<string, string> = {}
  for (const medium of media) {
    if (medium.status !== 'verified' || !medium.bytes || urls[medium.url]) continue
    const type = imageMimeType(medium.bytes)
    urls[medium.url] =
      type && RASTER_TYPES.has(type)
        ? createObjectURL(new Blob([medium.bytes], { type }))
        : dataUrl(medium.bytes, type ?? 'application/octet-stream')
  }
  return urls
}

/** Releases the blob: URLs made by createBlobUrls; data: URLs hold nothing to release. */
export const revokeBlobUrls = (
  urls: Record<string, string>,
  revokeObjectURL: (url: string) => void = (url) => URL.revokeObjectURL(url)
) => {
  for (const url of Object.values(urls)) if (url.startsWith('blob:')) revokeObjectURL(url)
}
