import type { TFunction } from 'i18next'
import coverage from './fonts/coverage.json'

export type ReportFormat = ReturnType<typeof createReportFormat>

/**
 * The report's numbers and dates, in its own language and in one time zone. Every figure is grouped ("4.812"), also
 * where a language leaves four digits together, so the columns read alike.
 */
export const createReportFormat = (t: TFunction, language: string, timeZone?: string) => {
  const integer = new Intl.NumberFormat(language, { maximumFractionDigits: 0, useGrouping: 'always' })
  const decimal = new Intl.NumberFormat(language, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const longDate = new Intl.DateTimeFormat(language, { dateStyle: 'long', timeZone })
  const clock = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone, ...options })
  const minutes = clock({})
  const seconds = clock({ second: '2-digit' })
  const offset = new Intl.DateTimeFormat('en', { timeZone, timeZoneName: 'shortOffset' })
  const day = new Intl.DateTimeFormat('en-CA', { timeZone })

  return {
    int: (value: number) => integer.format(value),
    /** A share (0 to 1) with two decimals, or nothing when there was nothing to divide by. */
    percent: (share?: number | null) =>
      typeof share === 'number'
        ? t('process_pdf.percent', { defaultValue: '{{value}}%', value: decimal.format(share * 100) })
        : '',
    date: (date: Date) => {
      const text = longDate.format(date)
      // Intl writes "desembre del 2026"; the app's Catalan is "de 2026".
      return language === 'ca' ? text.replace(' del ', ' de ') : text
    },
    time: (date: Date) => minutes.format(date),
    timeWithSeconds: (date: Date) => seconds.format(date),
    /** The time zone's offset at that moment: "UTC+1". */
    zone: (date: Date) =>
      (offset.formatToParts(date).find(({ type }) => type === 'timeZoneName')?.value ?? 'GMT').replace('GMT', 'UTC'),
    utc: (date: Date) => `${date.toISOString().slice(0, 19)}Z`,
    sameDay: (a: Date, b: Date) => day.format(a) === day.format(b),
  }
}

const covered = (codePoint: number) => coverage.some(([first, last]) => codePoint >= first && codePoint <= last)

// Symbols the fonts lack that read the same in plain characters.
const REWRITTEN: Record<string, string> = { '≤': '<=', '≥': '>=', '→': '->', '←': '<-', '\u2010': '-', '\u2011': '-' }

/**
 * The organization's text with only characters the report's fonts can draw (Latin, Greek and Cyrillic). Any other
 * prints as an empty box and can shift the ones after it: it becomes "?", so the reader sees that something is
 * missing, except for emoji, which are dropped.
 */
export const printableText = (text: string): string =>
  [...text.normalize('NFC')]
    .map((char) => {
      // After NFC, a combining mark is one that no letter of the fonts carries.
      if (covered(char.codePointAt(0) as number) && !/\p{M}/u.test(char)) return char
      if (char in REWRITTEN) return REWRITTEN[char]
      // Joiners and other characters that draw nothing.
      if (/[\p{Cf}\ufe00-\ufe0f\u20e3]/u.test(char)) return ''
      return /[\s\p{Cc}\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}]/u.test(char) ? ' ' : '?'
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
