/**
 * Browser-side check of what the voter is shown against what the chain (vocdoni-sequencer) committed.
 *
 * A SaaS process is published as a parent election, whose metadata document carries the
 * process title, description and media, plus one election per question, whose document
 * carries that question and its choices. Each election commits `metadataHash`: the lowercase
 * hex SHA-256 of the exact bytes served at its metadata URL.
 *
 * The voter's check reads no chain: it holds the page to the hashes the SaaS API serves. An
 * independent check (the organizer's) reads the hashes and the parent/children links from the
 * chain instead.
 * Images are covered by a `meta.mediaHashes` map, from each image URL (as written in the
 * metadata) to the SHA-256 of its bytes: the header by the parent document's, each choice
 * image (default and thumbnail) by its question document's. The backend hashes every image,
 * so an image a verified document does not list is a mismatch. A video is never hashed:
 * only its URL is covered, as the parent's `media.streamUri`.
 *
 * Everything that touches the network or WebCrypto is injected, so this module stays pure
 * and testable.
 */

/** Outcome of comparing fetched bytes with a committed hash. */
export type HashCheck = 'verified' | 'mismatch' | 'unverifiable' | 'no-hash'

/** Why a document or medium could not be checked. */
export type UnverifiableReason =
  | 'chain-unavailable'
  | 'unsupported-url'
  | 'fetch-failed'
  | 'too-large'
  | 'not-listed'
  /** The process was published without a parent election, so nothing commits its own fields. */
  | 'no-parent'
  /** The election committing the image exists but its document could not be verified. */
  | 'document-unverified'
  /** The election the image belongs to committed no metadata hash, so nothing covers it. */
  | 'not-committed'

/** A piece of the ballot the voter is shown, compared with the verified metadata document. */
export type ContentField =
  | 'process-title'
  | 'process-description'
  | 'question-title'
  | 'question-description'
  | 'choices'
  | 'choice-title'
  | 'choice-value'
  | 'choice-description'
  /** The choice's image URLs (default and thumbnail), not its bytes: those are checked as media. */
  | 'choice-image'
  | 'header'
  | 'stream'
  /** The chain lists exactly the page's question elections as the parent's children (chain check only). */
  | 'question-list'

export type FieldCheck = {
  field: ContentField
  /** Choice position, for `choice-title` / `choice-value`. */
  choice?: number
  status: Exclude<HashCheck, 'no-hash'>
}

export type DocumentVerification = {
  /** On-chain election id; absent for a process without a parent election. */
  electionId?: string
  metadataURL?: string
  expectedHash?: string
  actualHash?: string
  /**
   * `mismatch` either when the bytes differ from the committed hash, or when they match but
   * what the page shows differs from them (then `fields` names the differing pieces).
   */
  status: HashCheck
  reason?: UnverifiableReason
  /** Field-by-field comparison of the shown ballot with a hash-verified document. */
  fields?: FieldCheck[]
}

/** One displayed image, checked against the parent document's `meta.mediaHashes`. */
export type MediaVerification = {
  url: string
  /**
   * The image is committed on chain (its election has a metadata hash, or its process a
   * parent election), so it must verify before it is shown or a vote is cast.
   */
  committed: boolean
  expectedHash?: string
  actualHash?: string
  status: Exclude<HashCheck, 'no-hash'>
  reason?: UnverifiableReason
  /**
   * The exact bytes that matched `expectedHash`, present only when `verified`. The page
   * renders the image from these bytes, never from a second request to `url`, so the voter
   * sees what was verified.
   */
  bytes?: ArrayBuffer
}

export type ProcessVerification = {
  status: HashCheck
  /** The parent election's document: process title, description and media. */
  process: DocumentVerification
  /** One per published question. */
  documents: DocumentVerification[]
  media: MediaVerification[]
}

/** Multi-language text as served by the SaaS API or written in a metadata document. */
export type LocalizedValue = string | Record<string, string | undefined> | null | undefined

export type DisplayedChoice = {
  title?: LocalizedValue
  value?: number
  meta?: { image?: unknown; description?: unknown }
}

export type DisplayedQuestion = {
  /** On-chain election id; questions without one are not published and are skipped. */
  upstreamId?: string
  /** The question election's metadata document and its committed hash, as the SaaS API serves them. */
  metadataURL?: string
  metadataHash?: string
  title?: LocalizedValue
  description?: LocalizedValue
  choices?: DisplayedChoice[]
}

/** What the voter page renders, as read from the SaaS API. */
export type DisplayedProcess = {
  /** On-chain id of the parent election; absent for processes published without one. */
  upstreamId?: string
  /** The parent election's metadata document and its committed hash, as the SaaS API serves them. */
  metadataURL?: string
  metadataHash?: string
  title?: LocalizedValue
  description?: LocalizedValue
  header?: string
  streamUri?: string
  questions?: DisplayedQuestion[]
}

/** The chain API election fields the chain check reads. */
export type ChainElectionInfo = {
  metadataURL?: string
  metadataHash?: string
}

/** Chain reads for an independent check; the voter's check does without them. */
export type ChainReader = {
  getElection: (electionId: string) => Promise<ChainElectionInfo>
  /** The on-chain children (question elections) of a parent election. */
  getChildren: (parentElectionId: string) => Promise<string[]>
}

export type Sha256Hex = (bytes: ArrayBuffer | Uint8Array) => Promise<string>

/** Fetches a URL's raw bytes; rejects on network/CORS errors and non-2xx responses. */
export type FetchBytes = (url: string) => Promise<ArrayBuffer>

export type VerifyDeps = {
  /** When set, hashes and the parent/children links come from the chain instead of the SaaS API. */
  chain?: ChainReader
  fetchBytes: FetchBytes
  sha256: Sha256Hex
}

/** Thrown by a {@link FetchBytes} implementation when a resource exceeds its size cap. */
export class ResourceTooLargeError extends Error {
  constructor(url: string) {
    super(`resource too large to verify: ${url}`)
    this.name = 'ResourceTooLargeError'
  }
}

const toHex = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')

/** SHA-256 through WebCrypto, as lowercase hex. */
export const createSha256Hex =
  (subtle: SubtleCrypto | undefined = globalThis.crypto?.subtle): Sha256Hex =>
  async (bytes) => {
    if (!subtle) throw new Error('webcrypto is not available')
    const data = new Uint8Array(bytes)
    return toHex(new Uint8Array(await subtle.digest('SHA-256', data)))
  }

/** Lowercase hex without a `0x` prefix; undefined for an empty value. */
export const normalizeHash = (hash?: string | null): string | undefined => {
  const value = hash?.trim().toLowerCase().replace(/^0x/, '')
  return value ? value : undefined
}

/** Compares a computed hash with a committed one. */
export const compareHash = (actual: string | undefined, expected?: string | null): HashCheck => {
  const want = normalizeHash(expected)
  if (!want) return 'no-hash'
  const got = normalizeHash(actual)
  if (!got) return 'unverifiable'
  return got === want ? 'verified' : 'mismatch'
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Reads `meta.mediaHashes` from a parsed metadata document, keeping only string entries. */
export const readMediaHashes = (metadata: unknown): Record<string, string> => {
  if (!isRecord(metadata) || !isRecord(metadata.meta) || !isRecord(metadata.meta.mediaHashes)) return {}
  const hashes: Record<string, string> = {}
  for (const [url, hash] of Object.entries(metadata.meta.mediaHashes)) {
    const normalized = typeof hash === 'string' ? normalizeHash(hash) : undefined
    if (normalized) hashes[url] = normalized
  }
  return hashes
}

/** Parses metadata bytes as JSON; undefined when they are not valid JSON. */
const parseMetadata = (bytes: ArrayBuffer | Uint8Array): unknown => {
  try {
    return JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    return undefined
  }
}

const toLanguageMap = (value: unknown): Record<string, string> => {
  if (typeof value === 'string') return value ? { default: value } : {}
  if (!isRecord(value)) return {}
  return Object.fromEntries(
    Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1] !== '')
  )
}

/**
 * True when the shown text has exactly the document's languages, each with the same text: an
 * extra language on the page is uncommitted text the page could show.
 */
export const localizedMatches = (shown: unknown, documented: unknown): boolean => {
  const doc = toLanguageMap(documented)
  const page = toLanguageMap(shown)
  const languages = Object.keys(doc)
  return (
    languages.length === Object.keys(page).length && languages.every((language) => page[language] === doc[language])
  )
}

const sameText = (shown: unknown, documented: unknown) =>
  (typeof shown === 'string' ? shown : '') === (typeof documented === 'string' ? documented : '')

const check = (field: ContentField, matches: boolean, choice?: number): FieldCheck => ({
  field,
  ...(choice === undefined ? {} : { choice }),
  status: matches ? 'verified' : 'mismatch',
})

const record = (value: unknown): Record<string, unknown> => (isRecord(value) ? value : {})

/** Process-level fields: what the parent election's document vouches for. */
const PROCESS_FIELDS: ContentField[] = ['process-title', 'process-description', 'header', 'stream']

/**
 * Compares the process-level content the page shows (title, description, header, stream)
 * with the parent election's hash-verified metadata document.
 */
export const compareProcessContent = (process: DisplayedProcess, metadata: unknown): FieldCheck[] => {
  const doc = record(metadata)
  const media = record(doc.media)
  return [
    check('process-title', localizedMatches(process.title, doc.title)),
    check('process-description', localizedMatches(process.description, doc.description)),
    check('header', sameText(process.header, media.header)),
    check('stream', sameText(process.streamUri, media.streamUri)),
  ]
}

/** A choice image as `{ default, thumbnail }`: a plain URL string is its `default`. */
const imageUrls = (image: unknown): { default?: string; thumbnail?: string } => {
  if (typeof image === 'string') return image ? { default: image } : {}
  const value = record(image)
  return {
    default: typeof value.default === 'string' && value.default ? value.default : undefined,
    thumbnail: typeof value.thumbnail === 'string' && value.thumbnail ? value.thumbnail : undefined,
  }
}

/**
 * Compares one question as the page shows it (title, description, and each choice by
 * position: title, value, description and image URLs) with that question's hash-verified
 * metadata document, whose `choices[i].meta` carries the choice's description and image.
 */
export const compareQuestionContent = (question: DisplayedQuestion, metadata: unknown): FieldCheck[] => {
  const doc = record(metadata)
  const docQuestion = record(Array.isArray(doc.questions) ? doc.questions[0] : undefined)
  const docChoices: unknown[] = Array.isArray(docQuestion.choices) ? docQuestion.choices : []
  const shownChoices = question.choices ?? []

  const fields: FieldCheck[] = [
    check('question-title', localizedMatches(question.title, docQuestion.title)),
    check('question-description', localizedMatches(question.description, docQuestion.description)),
    check('choices', shownChoices.length === docChoices.length),
  ]
  shownChoices.forEach((choice, index) => {
    const docChoice = docChoices[index]
    if (!isRecord(docChoice)) {
      fields.push(
        check('choice-title', false, index),
        check('choice-value', false, index),
        check('choice-description', false, index),
        check('choice-image', false, index)
      )
      return
    }
    const docMeta = record(docChoice.meta)
    const shownImage = imageUrls(choice.meta?.image)
    const docImage = imageUrls(docMeta.image)
    fields.push(
      check('choice-title', localizedMatches(choice.title, docChoice.title), index),
      check('choice-value', choice.value === docChoice.value, index),
      check('choice-description', localizedMatches(choice.meta?.description, docMeta.description), index),
      check(
        'choice-image',
        sameText(shownImage.default, docImage.default) && sameText(shownImage.thumbnail, docImage.thumbnail),
        index
      )
    )
  })
  return fields
}

const isFetchableUrl = (url?: string): url is string => !!url && /^https?:\/\//i.test(url)

/** Same election ids, in any order: hex ids compared without case or `0x`. */
export const sameElections = (a: string[], b: string[]) => {
  const left = a.map((id) => normalizeHash(id)).sort()
  const right = b.map((id) => normalizeHash(id)).sort()
  return left.length === right.length && left.every((id, index) => id === right[index])
}

/**
 * Worst outcome wins. Documents decide the headline: all verified → verified, all without a
 * committed hash → no-hash, anything else → unverifiable. A process published without a
 * parent election (`no-parent`) does not hold back a verified headline: its process-level
 * fields are listed as not verifiable instead. A media mismatch overrides it all, but
 * unverifiable media do not: an unhashable link (a video platform) is expected.
 */
export const summarize = (
  process: DocumentVerification,
  documents: DocumentVerification[],
  media: MediaVerification[]
): HashCheck => {
  const all = process.reason === 'no-parent' ? documents : [process, ...documents]
  if (all.some((d) => d.status === 'mismatch') || media.some((m) => m.status === 'mismatch')) return 'mismatch'
  if (documents.length > 0 && all.every((d) => d.status === 'verified')) return 'verified'
  if (documents.length > 0 && all.every((d) => d.status === 'no-hash')) return 'no-hash'
  return 'unverifiable'
}

type FetchedDocument = {
  verification: DocumentVerification
  /** The election commits a metadata hash, and with it the images its document lists. */
  committed: boolean
  /** Parsed document (null when not JSON), only when its bytes match the committed hash. */
  metadata?: unknown
}

/** An election's document as the SaaS API points at it: its URL and committed hash. */
type DocumentRef = { electionId?: string; metadataURL?: string; metadataHash?: string }

/**
 * Hash-checks the metadata document an election commits. The URL and hash come from the
 * SaaS API, or from the chain when `deps.chain` is set.
 */
const fetchDocument = async (ref: DocumentRef, deps: VerifyDeps): Promise<FetchedDocument> => {
  const { electionId } = ref
  let info: ChainElectionInfo = { metadataURL: ref.metadataURL, metadataHash: ref.metadataHash }
  if (deps.chain && electionId) {
    try {
      info = await deps.chain.getElection(electionId)
    } catch {
      // Unknown whether it commits anything: treat it as committing, so nothing passes unchecked.
      return { verification: { electionId, status: 'unverifiable', reason: 'chain-unavailable' }, committed: true }
    }
  }

  const { metadataURL } = info
  const expectedHash = normalizeHash(info.metadataHash)
  const base = { electionId, metadataURL, expectedHash }

  if (!expectedHash) return { verification: { ...base, status: 'no-hash' }, committed: false }
  if (!isFetchableUrl(metadataURL)) {
    return { verification: { ...base, status: 'unverifiable', reason: 'unsupported-url' }, committed: true }
  }

  let bytes: ArrayBuffer
  try {
    bytes = await deps.fetchBytes(metadataURL)
  } catch (error) {
    const reason = error instanceof ResourceTooLargeError ? 'too-large' : 'fetch-failed'
    return { verification: { ...base, status: 'unverifiable', reason }, committed: true }
  }

  const actualHash = await deps.sha256(bytes)
  const status = compareHash(actualHash, expectedHash)
  // Content and media hashes are only as trustworthy as the document carrying them: read
  // them from a document the chain vouches for, never from one that failed the check.
  return {
    verification: { ...base, actualHash, status },
    committed: true,
    // A verified document that is not valid JSON still gets compared (as an empty one), so
    // the page cannot pass as verified against content nobody can read.
    metadata: status === 'verified' ? (parseMetadata(bytes) ?? null) : undefined,
  }
}

/**
 * Applies a field comparison to a hash-verified document. The page renders the SaaS API's
 * copy of the ballot, not the document: a matching hash proves nothing about the screen
 * until the two are compared field by field.
 */
const withFields = (verification: DocumentVerification, fields: FieldCheck[]): DocumentVerification => ({
  ...verification,
  status: fields.some((field) => field.status === 'mismatch') ? 'mismatch' : verification.status,
  fields,
})

/** Checks one image against the document that commits it (`source`, absent when there is none). */
const verifyImage = async (
  url: string,
  source: FetchedDocument | undefined,
  deps: VerifyDeps
): Promise<MediaVerification> => {
  if (!source) return { url, committed: false, status: 'unverifiable', reason: 'no-parent' }
  if (!source.committed) return { url, committed: false, status: 'unverifiable', reason: 'not-committed' }
  if (source.metadata === undefined) {
    return { url, committed: true, status: 'unverifiable', reason: 'document-unverified' }
  }

  // The backend hashes every image it publishes: one a verified document does not list was
  // not committed by the organizer.
  const expectedHash = readMediaHashes(source.metadata)[url]
  if (!expectedHash) return { url, committed: true, status: 'mismatch', reason: 'not-listed' }
  if (!isFetchableUrl(url)) {
    return { url, committed: true, expectedHash, status: 'unverifiable', reason: 'unsupported-url' }
  }

  let bytes: ArrayBuffer
  try {
    bytes = await deps.fetchBytes(url)
  } catch (error) {
    // CORS failures land here too: the browser hides the bytes, so the medium can't be checked.
    const reason = error instanceof ResourceTooLargeError ? 'too-large' : 'fetch-failed'
    return { url, committed: true, expectedHash, status: 'unverifiable', reason }
  }

  const actualHash = await deps.sha256(bytes)
  return compareHash(actualHash, expectedHash) === 'verified'
    ? { url, committed: true, expectedHash, actualHash, status: 'verified', bytes }
    : { url, committed: true, expectedHash, actualHash, status: 'mismatch' }
}

/**
 * Verifies a process as the page shows it against what its elections commit:
 *
 * - the parent election commits the process-level document: title, description, header,
 *   stream and the header's hash. A process published without one leaves those fields not
 *   verifiable. With a chain reader, the chain must also list exactly the page's question
 *   elections as the parent's children;
 * - each published question's election commits that question's document: title,
 *   description and choices;
 * - each displayed image is hashed against the `meta.mediaHashes` of the document that commits
 *   it: the header against the parent's, a choice image against its question's.
 */
export const verifyProcessMetadata = async (
  process: DisplayedProcess,
  deps: VerifyDeps
): Promise<ProcessVerification> => {
  const published = (process.questions ?? []).filter(
    (question): question is DisplayedQuestion & { upstreamId: string } => !!question.upstreamId
  )

  const hasParent = !!(process.upstreamId || process.metadataURL || process.metadataHash)
  const parentRef = {
    electionId: process.upstreamId,
    metadataURL: process.metadataURL,
    metadataHash: process.metadataHash,
  }
  const questionRef = (question: DisplayedQuestion & { upstreamId: string }) => ({
    electionId: question.upstreamId,
    metadataURL: question.metadataURL,
    metadataHash: question.metadataHash,
  })

  const [parent, questions, children] = await Promise.all([
    hasParent ? fetchDocument(parentRef, deps) : Promise.resolve(undefined),
    Promise.all(published.map((question) => fetchDocument(questionRef(question), deps))),
    deps.chain && process.upstreamId
      ? deps.chain.getChildren(process.upstreamId).catch(() => undefined)
      : Promise.resolve(undefined),
  ])

  const documents = questions.map(({ verification, metadata }, index) =>
    metadata === undefined ? verification : withFields(verification, compareQuestionContent(published[index], metadata))
  )

  let processVerification: DocumentVerification
  if (!parent) {
    processVerification = {
      status: 'unverifiable',
      reason: 'no-parent',
      fields: PROCESS_FIELDS.map((field): FieldCheck => ({ field, status: 'unverifiable' })),
    }
  } else {
    const fields: FieldCheck[] = []
    if (deps.chain && process.upstreamId) {
      fields.push(
        children === undefined
          ? { field: 'question-list', status: 'unverifiable' }
          : check(
              'question-list',
              sameElections(
                children,
                published.map((question) => question.upstreamId)
              )
            )
      )
    }
    if (parent.metadata !== undefined) fields.push(...compareProcessContent(process, parent.metadata))
    processVerification = fields.length ? withFields(parent.verification, fields) : parent.verification
  }

  // Only a document whose bytes match its committed hash vouches for image hashes. An image
  // shown in several places is fetched once and must pass against every document committing it.
  const sourceOf = new Map<DisplayedQuestion, FetchedDocument>(
    published.map((question, index) => [question, questions[index]])
  )
  const fetched = new Map<string, Promise<ArrayBuffer>>()
  const imageDeps: VerifyDeps = {
    ...deps,
    fetchBytes: (url) => {
      const bytes = fetched.get(url) ?? deps.fetchBytes(url)
      fetched.set(url, bytes)
      return bytes
    },
  }
  const media = await Promise.all(
    displayedImages(process).map(async ({ url, committers }) =>
      worstMedia(
        await Promise.all(
          committers.map((committer) =>
            verifyImage(url, committer === 'parent' ? parent : sourceOf.get(committer), imageDeps)
          )
        )
      )
    )
  )

  return {
    status: summarize(processVerification, documents, media),
    process: processVerification,
    documents,
    media,
  }
}

/** Severity when one image is checked against several documents: a mismatch, then a committed failure. */
const mediaSeverity = (medium: MediaVerification) => {
  if (medium.status === 'mismatch') return 0
  if (medium.committed && medium.status !== 'verified') return 1
  return medium.status === 'verified' ? 2 : 3
}

const worstMedia = (checks: MediaVerification[]) =>
  checks.reduce((worst, medium) => (mediaSeverity(medium) < mediaSeverity(worst) ? medium : worst))

/** A displayed image and what commits it: the parent (the header) or a published question (a choice image). */
export type DisplayedImage = { url: string; committers: Array<DisplayedQuestion | 'parent'> }

/**
 * The header and every choice image (default and thumbnail) as written, since the page looks them up by
 * the same string; a URL shown in several places is listed once, with all its committers. The video is
 * not one: its content is never hashed.
 */
export const displayedImages = (election: DisplayedProcess): DisplayedImage[] => {
  const images = new Map<string, DisplayedImage>()
  const push = (value: unknown, committer: DisplayedQuestion | 'parent') => {
    if (typeof value !== 'string' || !value.trim()) return
    const image = images.get(value) ?? { url: value, committers: [] }
    if (!image.committers.includes(committer)) image.committers.push(committer)
    images.set(value, image)
  }

  push(election.header, 'parent')
  for (const question of election.questions ?? []) {
    // Drafts are not on chain: nothing commits their images.
    if (!question.upstreamId) continue
    for (const choice of question.choices ?? []) {
      const { default: image, thumbnail } = imageUrls(choice.meta?.image)
      push(image, question)
      push(thumbnail, question)
    }
  }

  return [...images.values()]
}

/** Largest resource the browser downloads to hash. Larger ones are reported as too large. */
const MAX_VERIFIABLE_BYTES = 25 * 1024 * 1024

/**
 * A stalled request would hold the vote forever: it is aborted once no response or body chunk
 * arrives for this long, so a slow but steady download still completes.
 */
const FETCH_TIMEOUT_MS = 20_000

/** Thrown by {@link createFetchBytes} for a non-2xx response, which a retry would not change. */
export class HttpStatusError extends Error {
  constructor(
    readonly status: number,
    url: string
  ) {
    super(`request failed (${status}) for ${url}`)
    this.name = 'HttpStatusError'
  }
}

/**
 * {@link FetchBytes} on top of `fetch`: no credentials (public resources only), and a byte cap
 * enforced both from `Content-Length` and while streaming, so an oversized resource is not
 * downloaded just to be hashed.
 */
export const createFetchBytes =
  (
    fetchImpl: typeof fetch = globalThis.fetch,
    maxBytes = MAX_VERIFIABLE_BYTES,
    timeoutMs = FETCH_TIMEOUT_MS
  ): FetchBytes =>
  async (url) => {
    // Our own timer, not AbortSignal.any/timeout: browsers the build targets lack them.
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    const restartTimer = () => {
      clearTimeout(timer)
      timer = setTimeout(() => controller.abort(new Error(`request timed out for ${url}`)), timeoutMs)
    }
    restartTimer()
    try {
      return await readBytes(url, await fetchImpl(url, { credentials: 'omit', signal: controller.signal }), {
        controller,
        maxBytes,
        restartTimer,
      })
    } finally {
      clearTimeout(timer)
    }
  }

const readBytes = async (
  url: string,
  response: Response,
  { controller, maxBytes, restartTimer }: { controller: AbortController; maxBytes: number; restartTimer: () => void }
): Promise<ArrayBuffer> => {
  if (!response.ok) throw new HttpStatusError(response.status, url)
  restartTimer()

  const declared = Number(response.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > maxBytes) {
    controller.abort()
    throw new ResourceTooLargeError(url)
  }

  if (!response.body) {
    const buffer = await response.arrayBuffer()
    if (buffer.byteLength > maxBytes) throw new ResourceTooLargeError(url)
    return buffer
  }

  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    restartTimer()
    total += value.byteLength
    if (total > maxBytes) {
      controller.abort()
      throw new ResourceTooLargeError(url)
    }
    chunks.push(value)
  }

  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return bytes.buffer
}

/**
 * Retries a failed request after a short pause, so a transient network error does not leave the
 * ballot unverified. An HTTP error or an oversized resource would fail the same way again.
 */
export const withRetry =
  (fetchBytes: FetchBytes, attempts = 2, delayMs = 500): FetchBytes =>
  async (url) => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await fetchBytes(url)
      } catch (error) {
        if (error instanceof ResourceTooLargeError || error instanceof HttpStatusError || attempt >= attempts)
          throw error
        await new Promise((resolve) => setTimeout(resolve, delayMs))
      }
    }
  }

/** Reads an election's committed metadata URL and hash from the chain API (`/v2`). */
export const createGetChainElection =
  (gateway: string, fetchImpl: typeof fetch = globalThis.fetch) =>
  async (electionId: string): Promise<ChainElectionInfo> => {
    const id = electionId.replace(/^0x/i, '').toLowerCase()
    const response = await fetchImpl(`${gateway}/elections/${id}`)
    if (!response.ok) throw new Error(`chain election request failed (${response.status}) for ${id}`)
    const body = (await response.json()) as ChainElectionInfo
    return { metadataURL: body.metadataURL, metadataHash: body.metadataHash }
  }

const electionIdOf = (entry: unknown): string | undefined => {
  if (typeof entry === 'string') return entry
  const value = record(entry)
  const id = value.electionId ?? value.id
  return typeof id === 'string' ? id : undefined
}

/**
 * Lists a parent election's children from the chain API (`/v2/elections/{id}/children`,
 * pending in vocdoni/vocdoni-sequencer#172). Accepts a bare list or one under `elections` / `children`, of ids
 * or of election objects.
 */
export const createGetChildren =
  (gateway: string, fetchImpl: typeof fetch = globalThis.fetch) =>
  async (parentElectionId: string): Promise<string[]> => {
    const id = parentElectionId.replace(/^0x/i, '').toLowerCase()
    const response = await fetchImpl(`${gateway}/elections/${id}/children`)
    if (!response.ok) throw new Error(`chain children request failed (${response.status}) for ${id}`)
    const body: unknown = await response.json()
    const list = Array.isArray(body) ? body : (record(body).elections ?? record(body).children)
    if (!Array.isArray(list)) throw new Error(`unexpected chain children response for ${id}`)
    return list.map(electionIdOf).filter((child): child is string => !!child)
  }
