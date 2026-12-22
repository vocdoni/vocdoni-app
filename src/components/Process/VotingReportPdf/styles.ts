import { StyleSheet } from '@react-pdf/renderer'
import { FIGURES, SANS } from './fonts'

// One column in black ink, with a wide left margin for filing. Text sits on a few fixed line heights, so rows and
// paragraphs keep one rhythm down the page. All measures are points.

const PAGE = { width: 595.28, height: 841.89 }
/** `hang` is the column, inside the left margin, where section titles start and question numbers hang. */
const GRID = { left: 62, hang: 24, right: 56, top: 72, bottom: 66 }
export const FULL_WIDTH = PAGE.width - GRID.left - GRID.right
export const TEXT_WIDTH = FULL_WIDTH - GRID.hang
export const SCOPE_WIDTH = 240
/** Where the footer's margin starts: nothing else is drawn below. */
export const CONTENT_BOTTOM = PAGE.height - GRID.bottom
export const CONTENT_HEIGHT = CONTENT_BOTTOM - GRID.top

// The app's untinted neutrals (src/theme/colors.ts). No accent: colour would single something out.
export const INK = '#171717'
const SOFT = '#4d4d4d'
const HAIR = '#c9c9c9'
const BAR = '#6b6b6b'

/** Column widths of a results table: result, share, and the second share of a multiple choice. */
export const COLS = { value: 72, share: 78, baseShare: 82 }
/** Column widths of the turnout: "at least", count, share, and what the share is of. Ranges take more room. */
export const TURNOUT_COLS = {
  exact: { qualifier: 64, count: 62, share: 60, base: 96 },
  range: { qualifier: 0, count: 100, share: 92, base: 124 },
}
/** Between a share and what it is of. */
export const BASE_GAP = 5
export const DATA_LABEL_WIDTH = 150
export const CODES_PER_ROW = 7
/** Free space between a name or label and the figures to its right. */
export const GUTTER = 12
export const ROW = { padTop: 5, line: 13, padBottom: 4, bar: 2 }
export const CODE_SIZE = 42

const line = (size: number, leading: number) => ({ fontSize: size, lineHeight: leading / size })

export const styles = StyleSheet.create({
  page: {
    paddingTop: GRID.top,
    paddingBottom: GRID.bottom,
    paddingLeft: GRID.left,
    paddingRight: GRID.right,
    fontFamily: SANS,
    color: INK,
    ...line(9, 14),
  },

  // Running head and footer
  head: { position: 'absolute', top: 36, left: GRID.left, right: GRID.right },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  headText: { ...line(7.5, 10), color: SOFT },
  headTitle: { flex: 1, marginRight: 24, maxLines: 1, textOverflow: 'ellipsis' },
  headRule: { marginTop: 6, height: 0.5, backgroundColor: HAIR },
  foot: { position: 'absolute', bottom: 34, left: GRID.left, right: GRID.right },
  footRule: { height: 0.5, backgroundColor: HAIR, marginBottom: 6 },
  footText: { ...line(7.5, 10), color: SOFT },
  footRow: { flexDirection: 'row', justifyContent: 'space-between' },
  footPage: { ...line(7.5, 10), color: INK, fontFamily: FIGURES },

  // Masthead (first page)
  masthead: { marginTop: -40 },
  mastRule: { marginTop: 10, height: 1.5, backgroundColor: INK },
  docTypeRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 26 },
  docType: { ...line(10.5, 14), fontWeight: 600 },
  issued: { ...line(9, 14), color: SOFT },
  title: { lineHeight: 1.25 },
  organization: { ...line(12, 18) },
  mastText: { marginTop: 4 },
  facts: { marginTop: 12 },
  /** Running text: paragraphs are broken into lines by `Lines`, so every space keeps its natural width. */
  text: { ...line(9, 14) },

  // Sections
  section: { marginTop: 22 },
  sectionRule: { height: 1, backgroundColor: INK },
  sectionTitle: { ...line(13, 18), fontWeight: 600, marginTop: 6, marginBottom: 8 },
  body: { marginLeft: GRID.hang },
  paragraph: { marginBottom: 6 },
  note: { ...line(7.5, 11), color: SOFT },

  // Ledger rows (turnout, technical data)
  ledgerRow: { flexDirection: 'row', alignItems: 'baseline', paddingTop: 5, paddingBottom: 4 },
  ledgerRule: { height: 0.5, backgroundColor: HAIR },
  frameRule: { height: 0.75, backgroundColor: INK },
  ledgerLabel: { ...line(9.5, 13) },
  qualifier: { textAlign: 'right', ...line(9, 13), color: SOFT },
  figure: { textAlign: 'right', fontFamily: FIGURES, ...line(9.5, 13) },
  figureShare: { textAlign: 'right', fontFamily: FIGURES, ...line(9.5, 13) },
  figureBase: { paddingLeft: BASE_GAP },
  figureBaseText: { ...line(9, 13), color: SOFT },

  turnoutNote: { marginTop: 7 },

  // Questions
  question: { marginBottom: 20 },
  questionHead: { flexDirection: 'row' },
  questionNumber: { width: GRID.hang, ...line(11, 15), fontWeight: 600, fontFamily: FIGURES },
  questionTitle: { ...line(11, 15) },
  meta: { marginLeft: GRID.hang, marginTop: 3 },

  // Results table
  columns: { flexDirection: 'row', alignItems: 'flex-end', marginLeft: GRID.hang, marginTop: 8, paddingBottom: 4 },
  columnsRule: { marginLeft: GRID.hang, height: 0.75, backgroundColor: INK },
  columnLabel: { ...line(7.5, 10), color: SOFT },
  columnOption: { flex: 1 },
  columnValue: { width: COLS.value, textAlign: 'right' },
  columnShare: { width: COLS.share, textAlign: 'right' },
  columnBaseShare: { width: COLS.baseShare, textAlign: 'right' },
  row: { flexDirection: 'row', marginLeft: GRID.hang, paddingTop: ROW.padTop, paddingBottom: ROW.padBottom },
  name: { ...line(9.5, ROW.line) },
  value: { width: COLS.value, textAlign: 'right', fontFamily: FIGURES, ...line(9.5, ROW.line) },
  share: { width: COLS.share, textAlign: 'right', fontFamily: FIGURES, ...line(9.5, ROW.line) },
  baseShare: { width: COLS.baseShare, textAlign: 'right', fontFamily: FIGURES, ...line(9.5, ROW.line) },
  strong: { fontWeight: 600 },
  barZone: { marginLeft: GRID.hang, height: ROW.bar },
  barTrack: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 0.5, backgroundColor: HAIR },
  barFill: { position: 'absolute', left: 0, bottom: 0, height: ROW.bar, backgroundColor: BAR },
  totalRule: { marginLeft: GRID.hang, height: 0.75, backgroundColor: INK },
  statement: {
    marginLeft: GRID.hang,
    marginTop: 8,
    paddingTop: 7,
    paddingBottom: 7,
    borderTopWidth: 0.75,
    borderBottomWidth: 0.75,
    borderColor: INK,
  },
  tableNote: { marginLeft: GRID.hang, marginTop: 6 },

  // Technical data
  dataRow: { flexDirection: 'row', paddingTop: 2.5, paddingBottom: 2.5 },
  dataLabel: { width: DATA_LABEL_WIDTH, ...line(8.5, 12), color: SOFT },
  dataValue: { ...line(8.5, 12) },

  // Verification: one QR code per question
  codes: { flexDirection: 'row', marginLeft: GRID.hang, marginTop: 4 },
  code: { width: TEXT_WIDTH / CODES_PER_ROW, marginBottom: 8 },
  codeLabel: { ...line(7.5, 11), color: SOFT, marginBottom: 3 },
  linkRow: { flexDirection: 'row' },
  linkNumber: { width: GRID.hang, ...line(7, 11), fontFamily: FIGURES, color: SOFT },
  link: { ...line(7, 11), color: INK, textDecoration: 'none' },

  // Closing: scope and signature side by side
  closing: { flexDirection: 'row' },
  closingScope: { width: SCOPE_WIDTH, marginRight: 26 },
  closingSignature: { flex: 1 },
  signatureSpace: { height: 58, borderBottomWidth: 0.75, borderBottomColor: INK },
  signatureLabel: { ...line(7.5, 11), color: SOFT, marginTop: 4 },
  signatureField: { flexDirection: 'row', alignItems: 'flex-end', marginTop: 12 },
  signatureLine: { flex: 1, marginLeft: 6, borderBottomWidth: 0.5, borderBottomColor: HAIR },
})
