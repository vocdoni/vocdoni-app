/**
 * Lays out real voting report PDFs, with their real fonts, to catch blocks that cannot fit on a page: react-pdf
 * squeezes such a block onto one, overlapping its contents, and only tells us through a console warning.
 */
import { Font, pdf } from '@react-pdf/renderer'
import { cloneElement } from 'react'
import en from '~i18n/locales/en/common.json'
import { createTestI18n } from '~src/test-utils'
import { createElection, createQuestion, createQuestionResults, createResults } from './__fixtures__'
import { FIGURES, loadReportFonts, SANS } from './fonts'
import { breakLines } from './Lines'
import { createReportDocument } from './render-report'
import { buildVotingReport } from './report'
import { createReportFormat } from './report-format'
import { createReportText } from './report-text'
import { BASE_GAP, COLS, CONTENT_BOTTOM, DATA_LABEL_WIDTH, TURNOUT_COLS } from './styles'

const UNAVAILABLE_SPACE_WARNING = "can't wrap between pages"
// Real PDF layout is slow when the whole suite runs in parallel.
const LAYOUT_TIMEOUT = 30000

type ReportSize = {
  questions: number
  choices: number
  title?: string
  choiceName?: string
  weighted?: boolean
}

const buildReport = ({ questions, choices, title, choiceName, weighted }: ReportSize) => {
  const processQuestions = Array.from({ length: questions }, (_, questionIndex) =>
    createQuestion({
      id: `question-${questionIndex + 1}`,
      title: { default: title ?? `Question ${questionIndex + 1}` },
      choices: Array.from({ length: choices }, (_, choiceIndex) => ({
        title: { default: `${choiceName ?? 'Option'} ${choiceIndex + 1}` },
        value: choiceIndex,
      })),
    })
  )
  return buildVotingReport({
    election: createElection({
      questions: processQuestions,
      census: { size: 100, ...(weighted ? { weighted: true, totalWeight: 10_000 } : {}) },
    }),
    results: createResults({
      identifiedUsers: 50,
      questions: processQuestions.map((question) =>
        createQuestionResults({
          questionId: question.id,
          results: [Array.from({ length: choices }, (_, choiceIndex) => String(choiceIndex + 1))],
        })
      ),
    }),
    issuedAt: new Date('2026-01-03T10:00:00Z'),
  })
}

type LaidOutNode = {
  box?: { top: number; height: number }
  props?: { fixed?: boolean }
  children?: LaidOutNode[]
}
type LaidOutDocument = { children: LaidOutNode[] }

/** How far down its page the lowest node goes, without the running head and the footer. */
const lowestPoint = (nodes: LaidOutNode[] = [], top = 0): number =>
  Math.max(
    top,
    ...nodes
      .filter(({ props }) => !props?.fixed)
      .map(({ box, children }) => {
        const start = top + (box?.top ?? 0)
        return Math.max(start + (box?.height ?? 0), lowestPoint(children, start))
      })
  )

type ActEnvironment = typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }

const layOutReport = async (size: ReportSize) => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  // react-pdf renders with its own React root, outside Testing Library's act(). This is not a DOM
  // test, so turn off the act environment instead of letting React warn about every update.
  const actEnvironment = globalThis as ActEnvironment
  const wasActEnvironment = actEnvironment.IS_REACT_ACT_ENVIRONMENT
  actEnvironment.IS_REACT_ACT_ENVIRONMENT = false

  try {
    const { t } = await createTestI18n({ resources: { en: { common: en } } })
    const { type: Report, props } = await createReportDocument(buildReport(size), {
      t,
      language: 'en',
      timeZone: 'UTC',
    })
    let laidOut: LaidOutDocument = { children: [] }
    const document = cloneElement(Report(props), {
      onRender: (output: unknown) => {
        laidOut = (output as { _INTERNAL__LAYOUT__DATA_: LaidOutDocument })._INTERNAL__LAYOUT__DATA_
      },
    })
    await pdf(document).toBuffer()

    return {
      pages: laidOut.children.length,
      lowest: Math.max(...laidOut.children.map(({ children }) => lowestPoint(children))),
      squeezed: warn.mock.calls.filter(([message]) => String(message).includes(UNAVAILABLE_SPACE_WARNING)),
    }
  } finally {
    warn.mockRestore()
    actEnvironment.IS_REACT_ACT_ENVIRONMENT = wasActEnvironment
  }
}

describe('voting report PDF layout', () => {
  it.each([
    { questions: 6, choices: 2 },
    { questions: 3, choices: 6 },
    // Around the tallest question that is still kept whole.
    { questions: 1, choices: 24 },
    { questions: 1, choices: 25 },
    // A question whose title alone takes most of a page.
    { questions: 1, choices: 15, title: 'Lorem ipsum dolor sit amet, consectetur adipiscing elit. '.repeat(30) },
    // The narrowest option column, with names that take two lines.
    { questions: 1, choices: 15, choiceName: 'Candidate Josefina Martínez-Rodríguez '.repeat(3), weighted: true },
    // More codes than fit on a page with the section's title.
    { questions: 45, choices: 2 },
  ] satisfies ReportSize[])(
    'fits every block on a page with $questions questions of $choices options',
    async (size) => {
      const { squeezed, lowest, pages } = await layOutReport(size)

      expect(squeezed).toEqual([])
      expect(pages).toBeGreaterThan(1)
      expect(lowest).toBeLessThanOrEqual(CONTENT_BOTTOM + 0.5)
    },
    LAYOUT_TIMEOUT
  )

  it(
    'runs a table that does not fit on a page onto the next ones',
    async () => {
      const short = await layOutReport({ questions: 1, choices: 2 })
      const long = await layOutReport({ questions: 1, choices: 60 })

      expect(long.pages).toBeGreaterThan(short.pages + 1)
    },
    LAYOUT_TIMEOUT
  )
})

describe('voting report labels', () => {
  const locales = import.meta.glob<{ default: Record<string, unknown> }>('../../../i18n/locales/*/common.json')
  const languages = Object.keys(locales).map((path) => path.split('/').at(-2) as string)

  // react-pdf squeezes the spaces of a text a little wider than its column, and wraps a wider one.
  it.each(languages)('fit their columns in %s', async (language) => {
    const path = Object.keys(locales).find((entry) => entry.includes(`/${language}/`)) as string
    const { t } = await createTestI18n({
      lng: language,
      resources: { [language]: { common: (await locales[path]()).default } },
      options: { lowerCaseLng: true },
    })
    const measure = await loadReportFonts()
    const built = buildReport({ questions: 2, choices: 2, weighted: true })
    // Closed early, so that it has every technical row.
    const report = { ...built, scheduledEnd: built.end }
    const text = createReportText(report, t, createReportFormat(t, language, 'UTC'))
    const tooWide: string[] = []
    const check = (label: string | undefined, size: number, width: number) => {
      if (label && measure(label, size, 400) > width) tooWide.push(label)
    }

    for (const row of text.turnout.rows) {
      const cols = row.wide ? TURNOUT_COLS.range : TURNOUT_COLS.exact
      check(row.qualifier, 9, cols.qualifier)
      if (row.wide) check(row.base, 9, cols.base - BASE_GAP)
    }
    for (const unit of ['votes', 'points', 'weight'] as const) {
      const rows = [{ kind: 'option' as const, name: '', value: 1, share: 1, baseShare: 1 }]
      const columns = text.results.columns({ ...report.questions[0], unit, rows })
      check(columns.value, 7.5, COLS.value)
      check(columns.share, 7.5, COLS.share)
      check(columns.baseShare, 7.5, COLS.baseShare)
    }
    for (const { label } of text.technical.rows) check(label, 8.5, DATA_LABEL_WIDTH)

    expect(tooWide).toEqual([])
  })
})

describe('breakLines', () => {
  const textOf = (lines: ReturnType<typeof breakLines>) => lines.map((line) => line.map(({ text }) => text).join(''))

  it('breaks at spaces only, within the width, and leaves no word alone on the last line', async () => {
    const measure = await loadReportFonts()
    const text = 'Abstention over the census counts every member who did not vote.'
    const lines = textOf(breakLines(measure, [{ text }], 10, 140))

    expect(lines.join(' ')).toBe(text)
    expect(Math.max(...lines.map((line) => measure(line, 10, 400)))).toBeLessThanOrEqual(140)
    expect(lines[lines.length - 1]).toContain(' ')
  })

  it('cuts a word wider than a whole line, such as a link', async () => {
    const measure = await loadReportFonts()
    const lines = textOf(breakLines(measure, [{ text: `See ${'a'.repeat(80)}` }], 10, 100))

    expect(lines.join('').replace(' ', '')).toBe(`See${'a'.repeat(80)}`)
    expect(Math.max(...lines.map((line) => measure(line, 10, 400)))).toBeLessThanOrEqual(100)
  })

  it('keeps the weight of each run across lines', async () => {
    const measure = await loadReportFonts()
    const lines = breakLines(measure, [{ text: 'Single choice.', weight: 600 }, { text: ' Pick one.' }], 10, 500)

    expect(lines).toEqual([
      [
        { text: 'Single choice.', weight: 600 },
        { text: ' Pick one.', weight: 400 },
      ],
    ])
  })
})

describe('loadReportFonts', () => {
  it('downloads the fonts again after a failed attempt', async () => {
    for (const family of [SANS, FIGURES]) delete Font.getRegisteredFonts()[family]
    const load = vi.spyOn(Font, 'load').mockRejectedValueOnce(new Error('offline'))

    await expect(loadReportFonts()).rejects.toThrow('offline')
    expect(Font.getRegisteredFontFamilies()).not.toContain(SANS)
    load.mockRestore()

    const measure = await loadReportFonts()
    expect(measure('Vocdoni', 10, 400)).toBeGreaterThan(0)
  })
})
