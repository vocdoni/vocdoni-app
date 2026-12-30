// Builds the fonts the PDF report embeds from the static Commissioner WOFF files of @fontsource/commissioner, into
// src/components/Process/VotingReportPdf/fonts/. Run `pnpm report:fonts` after upgrading that package or
// @react-pdf/renderer, look at a report, and commit the files.
//
// The package's own files hit these limits of @react-pdf/renderer 4.4.1:
//
// 1. Accents. textkit splits "ó" into "o" and an accent, and drops the anchor offsets that place the accent. A `ccmp`
//    feature turns each pair back into the letter the font already draws.
// 2. Subsets. Latin, Latin Extended and Greek share one PostScript name, by which pdfkit keys fonts, so the second
//    file would reuse the glyphs of the first. They are merged into "Commissioner Report".
// 3. Figures. OpenType features cannot be switched on. "Commissioner Report Tabular" gives every digit one width.
// 4. Composite glyphs. fontkit caches their parts without the character they stand for, and the next document of the
//    session loses characters ("4.812" prints as ".812"). They are written out as plain outlines.
//
// Kerning is kept for the Latin subset only: its glyph ids are the ones that do not move.
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import zlib from 'node:zlib'
import prettier from 'prettier'

const root = fileURLToPath(new URL('..', import.meta.url))
const SOURCE = path.join(root, 'node_modules/@fontsource/commissioner')
const OUTPUT = path.join(root, 'src/components/Process/VotingReportPdf/fonts')
// The fontkit react-pdf itself uses, reached through it so the app needs no dependency of its own.
const fontkit = ['@react-pdf/renderer', '@react-pdf/font'].reduce(
  (from, name) => createRequire(from.resolve(name)),
  createRequire(import.meta.url)
)('fontkit')

const fontFile = (weight, tabular = false) =>
  path.join(OUTPUT, `commissioner-report${tabular ? '-tabular' : ''}-${weight}.ttf`)

const WEIGHTS = { 400: 'Regular', 600: 'SemiBold' }
// Latin first: its glyph ids must not move. Cyrillic is there for names; none of the app's languages needs it.
const SUBSETS = ['latin', 'latin-ext', 'greek', 'cyrillic']
const DIGITS = '0123456789'

const u16 = (...values) => {
  const buf = Buffer.alloc(values.length * 2)
  values.forEach((value, i) => buf.writeUInt16BE(value & 0xffff, i * 2))
  return buf
}
const u32 = (...values) => {
  const buf = Buffer.alloc(values.length * 4)
  values.forEach((value, i) => buf.writeUInt32BE(value >>> 0, i * 4))
  return buf
}
const pad4 = (buf) => (buf.length % 4 ? Buffer.concat([buf, Buffer.alloc(4 - (buf.length % 4))]) : buf)

// ---------------------------------------------------------------------------------------------------------- reading

const readWoff = (file) => {
  const buf = fs.readFileSync(file)
  if (buf.toString('latin1', 0, 4) !== 'wOFF') throw new Error(`${file} is not a WOFF 1 file`)
  const numTables = buf.readUInt16BE(12)
  const tables = new Map()
  for (let i = 0; i < numTables; i++) {
    const at = 44 + i * 20
    const offset = buf.readUInt32BE(at + 4)
    const compLength = buf.readUInt32BE(at + 8)
    const raw = buf.subarray(offset, offset + compLength)
    tables.set(
      buf.toString('latin1', at, at + 4),
      compLength < buf.readUInt32BE(at + 12) ? zlib.inflateSync(raw) : Buffer.from(raw)
    )
  }
  return { flavor: buf.readUInt32BE(4), tables }
}

/** One subset: its tables, glyph records, metrics and code point map (the map is read with fontkit). */
const readSubset = (subset, weight) => {
  const file = path.join(SOURCE, 'files', `commissioner-${subset}-${weight}-normal.woff`)
  const { flavor, tables } = readWoff(file)
  const numGlyphs = tables.get('maxp').readUInt16BE(4)
  const numHMetrics = tables.get('hhea').readUInt16BE(34)
  const loca = tables.get('loca')
  const glyf = tables.get('glyf')
  const hmtx = tables.get('hmtx')
  const longLoca = tables.get('head').readInt16BE(50) === 1
  const offsetOf = (id) => (longLoca ? loca.readUInt32BE(id * 4) : loca.readUInt16BE(id * 2) * 2)
  const glyphs = Array.from({ length: numGlyphs }, (_, id) =>
    Buffer.from(glyf.subarray(offsetOf(id), offsetOf(id + 1)))
  )
  const metrics = glyphs.map((_, id) => ({
    advance: hmtx.readUInt16BE(Math.min(id, numHMetrics - 1) * 4),
    bearing:
      id < numHMetrics ? hmtx.readInt16BE(id * 4 + 2) : hmtx.readInt16BE(numHMetrics * 4 + (id - numHMetrics) * 2),
  }))
  const font = fontkit.openSync(file)
  const cmap = new Map(font.characterSet.map((codePoint) => [codePoint, font.glyphForCodePoint(codePoint).id]))
  return { flavor, tables, glyphs, metrics, cmap }
}

// ---------------------------------------------------------------------------------------------------------- merging

// A glyph outline: contours of points in font units. `on` marks the points on the curve.

/** Contours of a simple glyph record. */
const decodeSimple = (glyph) => {
  const count = glyph.readInt16BE(0)
  let at = 10
  const ends = []
  for (let i = 0; i < count; i++, at += 2) ends.push(glyph.readUInt16BE(at))
  at += 2 + glyph.readUInt16BE(at) // instructions are dropped: a PDF does not hint
  const total = count ? ends[count - 1] + 1 : 0
  const flags = []
  while (flags.length < total) {
    const flag = glyph[at++]
    flags.push(flag)
    if (flag & 0x08) for (let repeat = glyph[at++]; repeat > 0; repeat--) flags.push(flag)
  }
  const readAxis = (shortBit, sameBit) => {
    let value = 0
    return flags.map((flag) => {
      if (flag & shortBit) value += flag & sameBit ? glyph[at++] : -glyph[at++]
      else if (!(flag & sameBit)) {
        value += glyph.readInt16BE(at)
        at += 2
      }
      return value
    })
  }
  const xs = readAxis(0x02, 0x10)
  const ys = readAxis(0x04, 0x20)
  const contours = []
  let start = 0
  for (const end of ends) {
    contours.push(
      xs.slice(start, end + 1).map((x, i) => ({ x, y: ys[start + i], on: (flags[start + i] & 0x01) === 1 }))
    )
    start = end + 1
  }
  return contours
}

/** Contours of any glyph record: a composite one is put together from its parts, moved and scaled as it says. */
const outlineOf = (glyphs, id, depth = 0) => {
  const glyph = glyphs[id]
  if (glyph.length === 0) return []
  if (glyph.readInt16BE(0) >= 0) return decodeSimple(glyph)
  if (depth > 8) throw new Error('composite glyphs nested too deep')
  const contours = []
  let at = 10
  for (;;) {
    const flags = glyph.readUInt16BE(at)
    const part = glyph.readUInt16BE(at + 2)
    at += 4
    if (!(flags & 0x0002)) throw new Error('composite glyph placed by point matching: not supported')
    const dx = flags & 0x0001 ? glyph.readInt16BE(at) : glyph.readInt8(at)
    const dy = flags & 0x0001 ? glyph.readInt16BE(at + 2) : glyph.readInt8(at + 1)
    at += flags & 0x0001 ? 4 : 2
    const f2dot14 = () => {
      at += 2
      return glyph.readInt16BE(at - 2) / 16384
    }
    let [a, b, c, d] = [1, 0, 0, 1]
    if (flags & 0x0008) a = d = f2dot14()
    else if (flags & 0x0040) [a, d] = [f2dot14(), f2dot14()]
    else if (flags & 0x0080) [a, b, c, d] = [f2dot14(), f2dot14(), f2dot14(), f2dot14()]
    for (const contour of outlineOf(glyphs, part, depth + 1)) {
      contours.push(
        contour.map(({ x, y, on }) => ({ x: Math.round(a * x + c * y + dx), y: Math.round(b * x + d * y + dy), on }))
      )
    }
    if (!(flags & 0x0020)) return contours
  }
}

/** A simple glyph record without instructions. Deltas take one byte when they fit and none when they are zero. */
const encodeSimple = (contours) => {
  const points = contours.flat()
  if (points.length === 0) return Buffer.alloc(0)
  const xs = points.map((point) => point.x)
  const ys = points.map((point) => point.y)
  let end = -1
  const ends = contours.map((contour) => (end += contour.length))
  const flags = points.map((point) => (point.on ? 0x01 : 0x00))
  const axis = (values, shortBit, sameBit) => {
    const bytes = []
    values.forEach((value, i) => {
      const delta = value - (i ? values[i - 1] : 0)
      if (delta === 0) flags[i] |= sameBit
      else if (Math.abs(delta) <= 255) {
        flags[i] |= shortBit | (delta > 0 ? sameBit : 0)
        bytes.push(Math.abs(delta))
      } else bytes.push((delta >> 8) & 0xff, delta & 0xff)
    })
    return Buffer.from(bytes)
  }
  const xBytes = axis(xs, 0x02, 0x10)
  const yBytes = axis(ys, 0x04, 0x20)
  return Buffer.concat([
    u16(contours.length, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), ...ends, 0),
    Buffer.from(flags),
    xBytes,
    yBytes,
  ])
}

/**
 * The subsets as one glyph set. Latin keeps its glyph ids, so its kerning and class tables stay valid. An empty
 * glyph is added for every combining accent the subsets lack: the decomposed text needs a glyph to hold the accent
 * until `ccmp` puts the letter together.
 */
const mergeSubsets = (weight) => {
  const [latin, ...others] = SUBSETS.map((subset) => readSubset(subset, weight))
  // Every glyph as a plain outline: composite glyphs are resolved inside their own subset, before ids move.
  const flatten = (subset) => subset.glyphs.map((_, id) => encodeSimple(outlineOf(subset.glyphs, id)))
  const glyphs = flatten(latin)
  const metrics = [...latin.metrics]
  const cmap = new Map(latin.cmap)
  for (const subset of others) {
    const shift = glyphs.length - 1 // glyph 0 (.notdef) is not repeated
    glyphs.push(...flatten(subset).slice(1))
    metrics.push(...subset.metrics.slice(1))
    for (const [codePoint, id] of subset.cmap) if (id !== 0 && !cmap.has(codePoint)) cmap.set(codePoint, id + shift)
  }
  // French groups digits with a narrow no-break space (U+202F), which Commissioner lacks: a thin space stands in, as a
  // glyph of its own because fontkit remembers each glyph with one character.
  const thinSpace = cmap.get(0x2009)
  cmap.set(0x202f, glyphs.length)
  glyphs.push(glyphs[thinSpace])
  metrics.push({ ...metrics[thinSpace] })

  const ligatures = [] // { components: glyph ids of the decomposed letter, glyph: the letter }
  for (const [codePoint, glyph] of [...cmap]) {
    const parts = [...String.fromCodePoint(codePoint).normalize('NFD')].map((char) => char.codePointAt(0))
    if (parts.length < 2 || !cmap.has(parts[0])) continue
    for (const part of parts.slice(1)) {
      if (cmap.has(part)) continue
      cmap.set(part, glyphs.length)
      glyphs.push(Buffer.alloc(0))
      metrics.push({ advance: 0, bearing: 0 })
    }
    ligatures.push({ components: parts.map((part) => cmap.get(part)), glyph })
  }
  return { latin, tables: new Map(latin.tables), glyphs, metrics, cmap, ligatures }
}

// ---------------------------------------------------------------------------------------------------------- tables

const glyfAndLoca = (glyphs) => {
  const offsets = []
  const parts = []
  let at = 0
  for (const glyph of glyphs) {
    offsets.push(at)
    const body = pad4(glyph)
    parts.push(body)
    at += body.length
  }
  return { glyf: Buffer.concat(parts), loca: u32(...offsets, at) }
}

const hmtxTable = (metrics) => {
  const buf = Buffer.alloc(metrics.length * 4)
  metrics.forEach(({ advance, bearing }, id) => {
    buf.writeUInt16BE(advance, id * 4)
    buf.writeInt16BE(bearing, id * 4 + 2)
  })
  return buf
}

/** cmap with one format 12 subtable (Windows, full Unicode). Only fontkit reads it: the PDF embeds glyph ids. */
const cmapTable = (cmap) => {
  const groups = []
  for (const [codePoint, glyph] of [...cmap].sort((a, b) => a[0] - b[0])) {
    const last = groups[groups.length - 1]
    if (last && codePoint === last.end + 1 && glyph === last.glyph + (last.end - last.start) + 1) last.end = codePoint
    else groups.push({ start: codePoint, end: codePoint, glyph })
  }
  const body = Buffer.concat(groups.map(({ start, end, glyph }) => u32(start, end, glyph)))
  return Buffer.concat([u16(0, 1, 3, 10), u32(12), u16(12, 0), u32(16 + body.length, 0, groups.length), body])
}

/**
 * GSUB with one feature, `ccmp`, and one ligature lookup: letter + combining accents becomes the accented letter.
 * It replaces the GSUB of the package (ligatures and contextual forms), which the report does not need.
 */
const gsubTable = (ligatures) => {
  const sets = new Map()
  for (const { components, glyph } of ligatures) {
    if (!sets.has(components[0])) sets.set(components[0], [])
    sets.get(components[0]).push({ rest: components.slice(1), glyph })
  }
  const firsts = [...sets.keys()].sort((a, b) => a - b)
  const setBodies = firsts.map((first) => {
    // Longest first: "ι + diaeresis + acute" has to win over "ι + diaeresis".
    const entries = sets.get(first).sort((a, b) => b.rest.length - a.rest.length)
    const bodies = entries.map(({ rest, glyph }) => u16(glyph, rest.length + 1, ...rest))
    let at = 2 + entries.length * 2
    const offsets = bodies.map((body) => {
      const offset = at
      at += body.length
      return offset
    })
    return Buffer.concat([u16(entries.length, ...offsets), ...bodies])
  })
  let at = 6 + firsts.length * 2
  const setOffsets = setBodies.map((body) => {
    const offset = at
    at += body.length
    return offset
  })
  if (at > 0xffff) throw new Error('ligature subtable too large for 16-bit offsets')
  const subtable = Buffer.concat([
    u16(1, at, firsts.length, ...setOffsets),
    ...setBodies,
    u16(1, firsts.length, ...firsts),
  ])
  const scriptList = Buffer.concat([u16(1), Buffer.from('DFLT', 'latin1'), u16(8, 4, 0, 0, 0xffff, 1, 0)])
  const featureList = Buffer.concat([u16(1), Buffer.from('ccmp', 'latin1'), u16(8, 0, 1, 0)])
  const lookupList = Buffer.concat([u16(1, 4, 4, 0, 1, 8), subtable])
  return Buffer.concat([
    u16(1, 0, 10, 10 + scriptList.length, 10 + scriptList.length + featureList.length),
    scriptList,
    featureList,
    lookupList,
  ])
}

/** The name table with a family and PostScript name of its own; copyright and licence records are kept. */
const nameTable = (name, family, style) => {
  const count = name.readUInt16BE(2)
  const strings = name.readUInt16BE(4)
  const utf16 = (text) => Buffer.from(text, 'utf16le').swap16()
  const records = new Map()
  for (let i = 0; i < count; i++) {
    const at = 6 + i * 12
    const id = name.readUInt16BE(at + 6)
    if (name.readUInt16BE(at) !== 3 || name.readUInt16BE(at + 4) !== 0x409 || ![0, 7, 11, 13, 14].includes(id)) continue
    const start = strings + name.readUInt16BE(at + 10)
    records.set(id, name.subarray(start, start + name.readUInt16BE(at + 8)))
  }
  records.set(1, utf16(family))
  records.set(2, utf16(style))
  records.set(3, utf16(`${family} ${style}; built from Commissioner for the Vocdoni results report`))
  records.set(4, utf16(`${family} ${style}`))
  records.set(6, utf16(`${family.replaceAll(' ', '')}-${style}`))
  const ids = [...records.keys()].sort((a, b) => a - b)
  let offset = 0
  const entries = ids.map((id) => {
    const entry = u16(3, 1, 0x409, id, records.get(id).length, offset)
    offset += records.get(id).length
    return entry
  })
  return Buffer.concat([u16(0, ids.length, 6 + ids.length * 12), ...entries, ...ids.map((id) => records.get(id))])
}

const checksum = (buf) => {
  const padded = pad4(buf)
  let sum = 0
  for (let i = 0; i < padded.length; i += 4) sum = (sum + padded.readUInt32BE(i)) >>> 0
  return sum
}

const writeSfnt = (flavor, tables) => {
  const tags = [...tables.keys()].sort()
  const n = tags.length
  const pow = 2 ** Math.floor(Math.log2(n))
  const directory = Buffer.concat([
    u32(flavor),
    u16(n, pow * 16, Math.log2(pow), n * 16 - pow * 16),
    Buffer.alloc(n * 16),
  ])
  let offset = directory.length
  const bodies = tags.map((tag, i) => {
    const data = tables.get(tag)
    directory.write(tag, 12 + i * 16, 'latin1')
    u32(checksum(data), offset, data.length).copy(directory, 12 + i * 16 + 4)
    offset += pad4(data).length
    return pad4(data)
  })
  const font = Buffer.concat([directory, ...bodies])
  // head.checkSumAdjustment makes the whole file sum to 0xB1B0AFBA.
  const headAt = font.readUInt32BE(12 + tags.indexOf('head') * 16 + 8)
  font.writeUInt32BE((0xb1b0afba - checksum(font)) >>> 0, headAt + 8)
  return font
}

/** A font file from a merged glyph set: only the tables fontkit and the PDF need. */
const buildFont = ({ latin, glyphs, metrics, cmap, ligatures }, family, weight, { kerning }) => {
  const source = latin.tables
  const head = Buffer.from(source.get('head'))
  head.writeUInt32BE(0, 8)
  head.writeInt16BE(1, 50) // long loca offsets
  const hhea = Buffer.from(source.get('hhea'))
  hhea.writeUInt16BE(glyphs.length, 34)
  const maxp = Buffer.from(source.get('maxp'))
  maxp.writeUInt16BE(glyphs.length, 4)
  const outlines = glyphs.filter((glyph) => glyph.length).map(decodeSimple)
  maxp.writeUInt16BE(Math.max(...outlines.map((contours) => contours.flat().length)), 6) // maxPoints
  maxp.writeUInt16BE(Math.max(...outlines.map((contours) => contours.length)), 8) // maxContours
  for (const offset of [10, 12, 28, 30]) maxp.writeUInt16BE(0, offset) // no composite glyphs are left
  const post = Buffer.from(source.get('post').subarray(0, 32))
  post.writeUInt32BE(0x00030000, 0) // format 3: no glyph names
  const { glyf, loca } = glyfAndLoca(glyphs)
  const tables = new Map([
    ['OS/2', source.get('OS/2')],
    ['cmap', cmapTable(cmap)],
    ['glyf', glyf],
    ['head', head],
    ['hhea', hhea],
    ['hmtx', hmtxTable(metrics)],
    ['loca', loca],
    ['maxp', maxp],
    ['name', nameTable(source.get('name'), family, WEIGHTS[weight])],
    ['post', post],
  ])
  if (ligatures.length) tables.set('GSUB', gsubTable(ligatures))
  if (kerning) for (const tag of ['GPOS', 'GDEF']) if (source.has(tag)) tables.set(tag, source.get(tag))
  return writeSfnt(latin.flavor, tables)
}

// ---------------------------------------------------------------------------------------------------------- figures

/** Sets every digit on the advance of the 8 and centres its outline there. */
const makeDigitsTabular = ({ glyphs, metrics, cmap }) => {
  const ids = [...DIGITS].map((digit) => cmap.get(digit.codePointAt(0)))
  // The 8 is the widest of the regular digits. The 0 is wider and loses a little side bearing; the 1 gains some.
  const cell = metrics[ids[8]].advance
  for (const id of ids) {
    const xMin = glyphs[id].readInt16BE(2)
    const xMax = glyphs[id].readInt16BE(6)
    const dx = Math.round((cell - (xMax - xMin)) / 2 - xMin)
    glyphs[id] = encodeSimple(
      decodeSimple(glyphs[id]).map((contour) => contour.map((point) => ({ ...point, x: point.x + dx })))
    )
    metrics[id] = { advance: cell, bearing: xMin + dx }
  }
}

// ---------------------------------------------------------------------------------------------------------- output

const FAMILY = 'Commissioner Report'
const TABULAR_FAMILY = 'Commissioner Report Tabular'

/** The characters the fonts can draw, as ranges of code points: the report replaces anything else before layout. */
const coverageOf = (cmap) => {
  const ranges = []
  for (const codePoint of [...cmap.keys()].sort((a, b) => a - b)) {
    const last = ranges[ranges.length - 1]
    if (last && codePoint === last[1] + 1) last[1] = codePoint
    else ranges.push([codePoint, codePoint])
  }
  return ranges
}

fs.mkdirSync(OUTPUT, { recursive: true })
// The licence has to travel with the fonts, modified ones included.
fs.copyFileSync(path.join(SOURCE, 'LICENSE'), path.join(OUTPUT, 'LICENSE'))
for (const weight of Object.keys(WEIGHTS)) {
  const merged = mergeSubsets(weight)
  if (weight === '400') {
    const coverage = JSON.stringify(coverageOf(merged.cmap))
    fs.writeFileSync(path.join(OUTPUT, 'coverage.json'), await prettier.format(coverage, { parser: 'json' }))
  }
  fs.writeFileSync(fontFile(weight), buildFont(merged, FAMILY, weight, { kerning: true }))
  makeDigitsTabular(merged)
  fs.writeFileSync(fontFile(weight, true), buildFont(merged, TABULAR_FAMILY, weight, { kerning: false }))
}
