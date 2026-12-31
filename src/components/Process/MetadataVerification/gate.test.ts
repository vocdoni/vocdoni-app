import { createBlobUrls, imageMimeType, resolveMediaSrc, revokeBlobUrls, voteGate } from './gate'
import type { MediaVerification, ProcessVerification } from './verify'

const HEADER = 'https://cdn.example.org/header.png'
const IMAGE = 'https://cdn.example.org/choice.png'

const bytesOf = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer

const verified = (url: string, text = 'png-bytes'): MediaVerification => ({
  url,
  committed: true,
  status: 'verified',
  expectedHash: 'ab',
  actualHash: 'ab',
  bytes: bytesOf(text),
})

const result = (status: ProcessVerification['status'], media: MediaVerification[] = []): ProcessVerification => ({
  status,
  process: { electionId: 'p0', status: status === 'no-hash' ? 'no-hash' : 'verified' },
  documents: [{ electionId: 'e1', status }],
  media,
})

describe('voteGate', () => {
  const base = { enabled: true, pending: false, failed: false }

  it('waits while the check runs', () => {
    expect(voteGate({ ...base, pending: true })).toBe('pending')
  })

  it('allows a verified ballot whose images all matched', () => {
    expect(voteGate({ ...base, data: result('verified', [verified(HEADER), verified(IMAGE)]) })).toBe('allowed')
  })

  it('blocks any mismatch, in the documents, the shown text or an image', () => {
    expect(voteGate({ ...base, data: result('mismatch') })).toBe('blocked')
  })

  it('holds a committed image that could not be fetched and hashed as unverified', () => {
    const unfetched: MediaVerification = { url: IMAGE, committed: true, status: 'unverifiable', reason: 'fetch-failed' }
    expect(voteGate({ ...base, data: result('verified', [verified(HEADER), unfetched]) })).toBe('unverified')
  })

  it('holds a committed document the storage could not serve as unverified', () => {
    const data = result('unverifiable')
    data.documents = [{ electionId: 'e1', status: 'unverifiable', reason: 'fetch-failed' }]
    expect(voteGate({ ...base, data })).toBe('unverified')
  })

  it('does not hold back a process published without a parent election', () => {
    const data = result('verified')
    data.process = { status: 'unverifiable', reason: 'no-parent' }
    expect(voteGate({ ...base, data })).toBe('allowed')
  })

  it('holds the vote as unverified when the check itself failed', () => {
    expect(voteGate({ ...base, failed: true })).toBe('unverified')
  })

  it('does not block an election that committed no hash at all', () => {
    expect(voteGate({ ...base, data: result('no-hash') })).toBe('allowed')
  })

  it('holds a choice image whose question document could not be verified', () => {
    const unchecked: MediaVerification = {
      url: IMAGE,
      committed: true,
      status: 'unverifiable',
      reason: 'document-unverified',
    }
    expect(voteGate({ ...base, data: result('verified', [verified(HEADER), unchecked]) })).toBe('unverified')
  })

  it('tells content that can never be checked here from a failure a retry may clear', () => {
    const tooLarge: MediaVerification = { url: IMAGE, committed: true, status: 'unverifiable', reason: 'too-large' }
    expect(voteGate({ ...base, data: result('verified', [verified(HEADER), tooLarge]) })).toBe('uncheckable')
    const data = result('unverifiable')
    data.documents = [{ electionId: 'e1', status: 'unverifiable', reason: 'unsupported-url' }]
    expect(voteGate({ ...base, data })).toBe('uncheckable')
  })

  it('does not block images nothing commits', () => {
    const noParent: MediaVerification = { url: HEADER, committed: false, status: 'unverifiable', reason: 'no-parent' }
    const notCommitted: MediaVerification = {
      url: IMAGE,
      committed: false,
      status: 'unverifiable',
      reason: 'not-committed',
    }
    expect(voteGate({ ...base, data: result('verified', [noParent, notCommitted]) })).toBe('allowed')
  })

  it('allows the vote when there is nothing to check', () => {
    expect(voteGate({ ...base, enabled: false, pending: true })).toBe('allowed')
  })
})

describe('resolveMediaSrc', () => {
  const blobUrls = { [HEADER]: 'blob:header' }

  it('renders a committed image only from its verified bytes', () => {
    const data = result('verified', [verified(HEADER)])
    expect(resolveMediaSrc(HEADER, { enabled: true, mounted: true, hasParent: true, data, blobUrls })).toBe(
      'blob:header'
    )
  })

  it('never falls back to the original URL for a committed image', () => {
    // Still checking, failed, or mismatched: nothing is shown rather than unverified bytes.
    expect(resolveMediaSrc(HEADER, { enabled: true, mounted: true, hasParent: true, blobUrls: {} })).toBeUndefined()
    const data = result('mismatch', [{ url: IMAGE, committed: true, status: 'mismatch' }])
    expect(resolveMediaSrc(IMAGE, { enabled: true, mounted: true, hasParent: true, data, blobUrls })).toBeUndefined()
  })

  it('keeps the original URL where nothing commits the image', () => {
    expect(resolveMediaSrc(HEADER, { enabled: true, mounted: true, hasParent: false, blobUrls: {} })).toBe(HEADER)
    const data = result('verified', [{ url: IMAGE, committed: false, status: 'unverifiable', reason: 'not-committed' }])
    expect(resolveMediaSrc(IMAGE, { enabled: true, mounted: true, hasParent: true, data, blobUrls: {} })).toBe(IMAGE)
    expect(
      resolveMediaSrc(HEADER, { enabled: true, mounted: true, hasParent: true, data: result('no-hash'), blobUrls: {} })
    ).toBe(HEADER)
  })

  it('keeps the original URL when the check cannot run', () => {
    expect(resolveMediaSrc(HEADER, { enabled: false, mounted: true, hasParent: true, blobUrls: {} })).toBe(HEADER)
  })

  it('does not load a committed image from its URL before mount, so the server never does', () => {
    expect(resolveMediaSrc(HEADER, { enabled: false, mounted: false, hasParent: true, blobUrls: {} })).toBeUndefined()
  })

  it('renders nothing without a URL', () => {
    expect(resolveMediaSrc(undefined, { enabled: true, mounted: true, hasParent: false, blobUrls })).toBeUndefined()
  })
})

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]
const bytesFrom = (...parts: (number[] | string)[]) =>
  new Uint8Array(parts.flatMap((part) => (typeof part === 'string' ? [...part].map((c) => c.charCodeAt(0)) : part)))
    .buffer as ArrayBuffer

describe('imageMimeType', () => {
  it('types SVG, with or without an XML prolog', () => {
    expect(imageMimeType(bytesOf('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBe('image/svg+xml')
    expect(imageMimeType(bytesOf('<?xml version="1.0"?>\n<svg></svg>'))).toBe('image/svg+xml')
  })

  it('types SVG after comments and a DOCTYPE, however long', () => {
    const doctype = '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">'
    expect(imageMimeType(bytesOf(`<!-- Generator: Illustrator -->\n${doctype}\n<svg></svg>`))).toBe('image/svg+xml')
    expect(imageMimeType(bytesOf(`<?xml version="1.0"?>\n<!-- ${'x'.repeat(2000)} -->\n<svg></svg>`))).toBe(
      'image/svg+xml'
    )
    expect(imageMimeType(bytesOf('<!DOCTYPE svg [ <!ENTITY a "b"> ]>\n<svg></svg>'))).toBe('image/svg+xml')
  })

  it('types raster formats by their signature', () => {
    expect(imageMimeType(bytesFrom(PNG))).toBe('image/png')
    expect(imageMimeType(bytesFrom([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg')
    expect(imageMimeType(bytesFrom('GIF89a'))).toBe('image/gif')
    expect(imageMimeType(bytesFrom('RIFF', [0, 0, 0, 0], 'WEBPVP8 '))).toBe('image/webp')
    expect(imageMimeType(bytesFrom([0, 0, 0, 0x1c], 'ftypavif'))).toBe('image/avif')
  })

  it('types nothing else', () => {
    expect(imageMimeType(bytesOf('<html><script>alert(1)</script></html>'))).toBeUndefined()
    expect(imageMimeType(bytesOf('<?xml version="1.0"?>\n<html><svg></svg></html>'))).toBeUndefined()
    expect(imageMimeType(bytesFrom([0x89, 0x50, 0x4e, 0x47]))).toBeUndefined()
  })
})

describe('createBlobUrls', () => {
  it('makes one URL per verified image, from the hashed bytes', () => {
    const blobs: Blob[] = []
    const create = (blob: Blob) => {
      blobs.push(blob)
      return `blob:${blobs.length}`
    }
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"></svg>'
    const html = '<html><script>alert(1)</script></html>'
    const PAGE = 'https://cdn.example.org/page.png'

    const urls = createBlobUrls(
      [
        { url: HEADER, committed: true, status: 'verified', bytes: bytesFrom(PNG) },
        verified(IMAGE, svg),
        verified(PAGE, html),
        { url: 'https://cdn.example.org/bad.png', committed: true, status: 'mismatch' },
      ],
      create
    )

    // Only a typed raster image is a same-origin blob: URL; SVG or unknown bytes would run
    // their scripts there, so they become opaque-origin data: URLs.
    expect(urls).toEqual({
      [HEADER]: 'blob:1',
      [IMAGE]: `data:image/svg+xml;base64,${btoa(svg)}`,
      [PAGE]: `data:application/octet-stream;base64,${btoa(html)}`,
    })
    expect(blobs).toHaveLength(1)
    expect(blobs[0].type).toBe('image/png')
    expect(blobs[0].size).toBe(PNG.length)
  })
})

describe('revokeBlobUrls', () => {
  it('revokes blob: URLs and skips data: URLs', () => {
    const revoke = vi.fn()
    revokeBlobUrls({ [HEADER]: 'blob:1', [IMAGE]: 'data:image/svg+xml;base64,PHN2Zz4=' }, revoke)
    expect(revoke.mock.calls).toEqual([['blob:1']])
  })
})
