import { Font } from '@react-pdf/renderer'
import { createMeasurer, type MeasuredFont, type Measurer } from '../measure'
import regular from './commissioner-report-400.ttf'
import semibold from './commissioner-report-600.ttf'
import tabularRegular from './commissioner-report-tabular-400.ttf'
import tabularSemibold from './commissioner-report-tabular-600.ttf'

// Commissioner as `scripts/report-fonts.mjs` rebuilds it: react-pdf misplaces accents and drops characters with the
// files of the package (the script says why).

/** Sets the report's text. */
export const SANS = 'Commissioner Report'
/** The same design with every digit on one width, for figures that line up in a column. */
export const FIGURES = 'Commissioner Report Tabular'

const FILES = { [SANS]: { 400: regular, 600: semibold }, [FIGURES]: { 400: tabularRegular, 600: tabularSemibold } }
export type FontWeight = 400 | 600
const WEIGHTS: FontWeight[] = [400, 600]

// Under Vitest an asset import is a URL from the project root, and react-pdf reads files from disk.
const source = (url: string) => (import.meta.env.VITEST ? `${process.cwd()}${url}` : url)

/** Loads the report's fonts, once, and returns what measures text set in them. */
export const loadReportFonts = async (): Promise<Measurer> => {
  const families = [SANS, FIGURES] as const
  if (!Font.getRegisteredFontFamilies().includes(SANS)) {
    for (const family of families) {
      Font.register({
        family,
        fonts: WEIGHTS.map((fontWeight) => ({ src: source(FILES[family][fontWeight]), fontWeight })),
      })
    }
    // Names and identifiers must read whole: no word is ever broken.
    Font.registerHyphenationCallback((word) => [word])
  }
  try {
    await Promise.all(
      families.flatMap((fontFamily) => WEIGHTS.map((fontWeight) => Font.load({ fontFamily, fontWeight })))
    )
  } catch (error) {
    // react-pdf keeps a failed download for good: forget the fonts, so the next report asks for them again.
    for (const family of families) delete Font.getRegisteredFonts()[family]
    throw error
  }
  // fontkit ships no types, so react-pdf's own type of a loaded font lacks its methods.
  const fontOf = (fontWeight: FontWeight) =>
    Font.getFont({ fontFamily: SANS, fontWeight }).data as unknown as MeasuredFont | null
  return createMeasurer({ 400: fontOf(400), 600: fontOf(600) })
}
