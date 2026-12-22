import { pdf } from '@react-pdf/renderer'
import type { TFunction } from 'i18next'
import { loadReportFonts } from './fonts'
import { VotingReportDocument } from './pdf-document'
import { createReportFormat, printableText } from './report-format'
import { createReportText } from './report-text'
import type { VotingReport } from './report'

/** The report with the organization's own words in characters its fonts can draw. */
const printable = (report: VotingReport): VotingReport => ({
  ...report,
  title: printableText(report.title),
  organization: { ...report.organization, name: printableText(report.organization.name) },
  questions: report.questions.map((question) => ({
    ...question,
    title: printableText(question.title),
    rows: question.rows.map((row) => ({ ...row, name: printableText(row.name) })),
  })),
})

export type RenderOptions = {
  t: TFunction
  language: string
  /** The zone the report's times are written in; the browser's own unless set. */
  timeZone?: string
}

/** The report as a react-pdf document, with its fonts loaded. */
export const createReportDocument = async (source: VotingReport, { t, language, timeZone }: RenderOptions) => {
  const measure = await loadReportFonts()
  const report = printable(source)
  const format = createReportFormat(t, language, timeZone)
  return (
    <VotingReportDocument
      report={report}
      text={createReportText(report, t, format)}
      format={format}
      measure={measure}
      language={language}
    />
  )
}

/**
 * Renders the report to a PDF blob. Kept apart from the button so `@react-pdf/renderer` (about 1.5 MB) and the fonts
 * are only downloaded, through a dynamic import, when someone asks for a report.
 */
export const renderVotingReportPdf = async (report: VotingReport, options: RenderOptions): Promise<Blob> =>
  pdf(await createReportDocument(report, options)).toBlob()
