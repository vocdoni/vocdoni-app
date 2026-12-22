import { Document, G, Link, Page, Path, Svg, Text, View } from '@react-pdf/renderer'
import type { ReactNode } from 'react'
import { LOGO_PATHS } from '~components/Layout/logo-paths'
import { createContinuation } from './continuation'
import { breakLines, Lines, type Run } from './Lines'
import type { Measurer } from './measure'
import { QrCode } from './QrCode'
import type { ReportFormat } from './report-format'
import { hasBaseShare, type ReportText, type TurnoutRow } from './report-text'
import type { ReportQuestion, ReportRow, VotingReport } from './report'
import {
  BASE_GAP,
  CODE_SIZE,
  CODES_PER_ROW,
  COLS,
  CONTENT_HEIGHT,
  DATA_LABEL_WIDTH,
  FULL_WIDTH,
  GUTTER,
  INK,
  ROW,
  SCOPE_WIDTH,
  styles,
  TEXT_WIDTH,
  TURNOUT_COLS,
} from './styles'

export type VotingReportDocumentProps = {
  report: VotingReport
  text: ReportText
  format: ReportFormat
  measure: Measurer
  language: string
}

// ---------------------------------------------------------------------------------------------------- page furniture

/** From page 2 on, what the page belongs to: a loose sheet still says it. Page 1 carries the masthead instead. */
const RunningHead = ({ report, text }: VotingReportDocumentProps) => (
  <View
    fixed
    style={styles.head}
    render={({ pageNumber }) =>
      pageNumber === 1 ? null : (
        <View>
          <View style={styles.headRow}>
            <Text style={[styles.headText, styles.headTitle]}>
              {report.organization.name} · {report.title}
            </Text>
            <Text style={styles.headText}>{text.title}</Text>
          </View>
          <View style={styles.headRule} />
        </View>
      )
    }
  />
)

const Footer = ({ text }: VotingReportDocumentProps) => (
  <View
    fixed
    style={styles.foot}
    // The whole footer is dynamic: a dynamic Text inside a fixed View is misplaced in long documents. react-pdf passes
    // the page count to every dynamic node, but only types it for Text.
    render={(page) => {
      const { pageNumber, totalPages } = page as unknown as { pageNumber: number; totalPages: number }
      return (
        <View>
          <View style={styles.footRule} />
          <View style={styles.footRow}>
            <Text style={styles.footText}>{text.issued}</Text>
            <Text style={styles.footPage}>{text.page(pageNumber, totalPages)}</Text>
          </View>
          <Text style={styles.footText}>{text.voteId}</Text>
        </View>
      )
    }}
  />
)

const LOGO_WIDTH = 96

const VocdoniLogo = () => (
  <Svg viewBox='0 0 1001 216' style={{ width: LOGO_WIDTH, height: (LOGO_WIDTH * 216) / 1001 }}>
    <G fill={INK}>
      {Object.entries(LOGO_PATHS).map(([name, d]) => (
        <Path key={name} d={d} />
      ))}
    </G>
  </Svg>
)

const titleSize = (title: string) => (title.length <= 44 ? 24 : title.length <= 90 ? 19 : 15)

const Masthead = ({ report, text, measure }: VotingReportDocumentProps) => (
  <View style={styles.masthead}>
    <VocdoniLogo />
    <View style={styles.mastRule} />
    <View style={styles.docTypeRow}>
      <Text style={styles.docType}>{text.title}</Text>
      <Text style={styles.issued}>{text.issuedOn}</Text>
    </View>
    <View style={styles.mastText}>
      <Lines measure={measure} width={FULL_WIDTH} style={{ ...styles.title, fontSize: titleSize(report.title) }}>
        {[{ text: report.title, weight: 600 }]}
      </Lines>
    </View>
    <View style={styles.mastText}>
      <Lines measure={measure} width={FULL_WIDTH} style={styles.organization}>
        {report.organization.name}
      </Lines>
    </View>
    <View style={styles.facts}>
      <Lines measure={measure} width={FULL_WIDTH} style={styles.text}>
        {text.summary}
      </Lines>
    </View>
  </View>
)

const SectionTitle = ({ children }: { children: string }) => (
  // The presence ahead keeps a title from ending a page on its own.
  <View wrap={false} minPresenceAhead={70}>
    <View style={styles.sectionRule} />
    <Text style={styles.sectionTitle}>{children}</Text>
  </View>
)

const Section = ({ title, children, wrap = true }: { title: string; children: ReactNode; wrap?: boolean }) => (
  <View style={styles.section} wrap={wrap}>
    <SectionTitle>{title}</SectionTitle>
    {children}
  </View>
)

/** A thin rule between rows, a darker one after the last. */
const RowRule = ({ last }: { last: boolean }) => <View style={last ? styles.frameRule : styles.ledgerRule} />

// ----------------------------------------------------------------------------------------------------------- turnout

const TurnoutLine = ({ row, last, measure }: { row: TurnoutRow; last: boolean; measure: Measurer }) => {
  const strong = row.strong ? styles.strong : {}
  const cols = row.wide ? TURNOUT_COLS.range : TURNOUT_COLS.exact
  const labelWidth = TEXT_WIDTH - cols.qualifier - cols.count - cols.share - cols.base
  return (
    <View>
      <View style={styles.ledgerRow}>
        <Lines measure={measure} width={labelWidth} style={styles.ledgerLabel}>
          {[{ text: row.label, weight: row.strong ? 600 : 400 }]}
        </Lines>
        <Text style={[styles.qualifier, { width: cols.qualifier }]}>{row.qualifier}</Text>
        <Text style={[styles.figure, strong, { width: cols.count }]}>{row.count}</Text>
        <Text style={[styles.figureShare, strong, { width: cols.share }]}>{row.share}</Text>
        <View style={styles.figureBase}>
          <Lines measure={measure} width={cols.base - BASE_GAP} style={styles.figureBaseText}>
            {row.base ?? ''}
          </Lines>
        </View>
      </View>
      <RowRule last={last} />
    </View>
  )
}

const Turnout = ({ text: { turnout }, measure }: VotingReportDocumentProps) => (
  <Section title={turnout.title} wrap={false}>
    <View style={styles.body}>
      <View style={styles.frameRule} />
      {turnout.rows.map((row, index) => (
        <TurnoutLine key={row.label} row={row} last={index === turnout.rows.length - 1} measure={measure} />
      ))}
      {turnout.note ? (
        <View style={styles.turnoutNote}>
          <Lines measure={measure} width={TEXT_WIDTH} style={styles.note}>
            {turnout.note}
          </Lines>
        </View>
      ) : null}
    </View>
  </Section>
)

// ----------------------------------------------------------------------------------------------------------- results

type QuestionProps = VotingReportDocumentProps & { question: ReportQuestion }

const ColumnLabels = ({ question, text, continued = false }: QuestionProps & { continued?: boolean }) => {
  const columns = text.results.columns(question)
  const option = continued ? `${text.results.continued(question)} · ${columns.option}` : columns.option
  return (
    <View>
      <View style={styles.columns}>
        <Text style={[styles.columnLabel, styles.columnOption]}>{option}</Text>
        <Text style={[styles.columnLabel, styles.columnValue]}>{columns.value}</Text>
        <Text style={[styles.columnLabel, styles.columnShare]}>{columns.share}</Text>
        {columns.baseShare ? (
          <Text style={[styles.columnLabel, styles.columnBaseShare]}>{columns.baseShare}</Text>
        ) : null}
      </View>
      <View style={styles.columnsRule} />
    </View>
  )
}

/** The room an option's name has, before the figures. */
const nameWidth = (question: ReportQuestion) =>
  TEXT_WIDTH - GUTTER - COLS.value - COLS.share - (hasBaseShare(question) ? COLS.baseShare : 0)

/**
 * One option. The rule that closes the row is its bar, as long as its share of the total. Every option looks the same,
 * the most voted one included: which of them win is for the organization to say.
 */
const ResultLine = ({ row, question, text, format, measure }: QuestionProps & { row: ReportRow }) => (
  <View wrap={false}>
    <View style={styles.row}>
      <View style={styles.columnOption}>
        <Lines measure={measure} width={nameWidth(question)} style={styles.name}>
          {text.results.name(row)}
        </Lines>
      </View>
      <Text style={styles.value}>{format.int(row.value)}</Text>
      <Text style={styles.share}>{format.percent(row.share)}</Text>
      {hasBaseShare(question) ? <Text style={styles.baseShare}>{format.percent(row.baseShare)}</Text> : null}
    </View>
    <View style={styles.barZone}>
      <View style={styles.barTrack} />
      {row.share ? <View style={[styles.barFill, { width: `${Math.max(row.share * 100, 0.4)}%` }]} /> : null}
    </View>
  </View>
)

const TotalLine = ({ question, text, format }: QuestionProps) => (
  <View>
    <View style={styles.row}>
      <Text style={[styles.name, styles.columnOption, styles.strong]}>{text.results.total}</Text>
      <Text style={[styles.value, styles.strong]}>{format.int(question.total)}</Text>
      <Text style={[styles.share, styles.strong]}>{question.total ? format.percent(1) : ''}</Text>
      {hasBaseShare(question) ? <Text style={styles.baseShare} /> : null}
    </View>
    <View style={styles.totalRule} />
  </View>
)

const methodRuns = ({ name, rule }: { name: string; rule: string }): Run[] => [
  { text: name, weight: 600 },
  { text: ` ${rule}` },
]

const isStatement = ({ status }: ReportQuestion) => status === 'canceled' || status === 'unreadable'

/** Whether the question fits on one page, so it can be kept whole. */
const fitsOnPage = ({ question, text, measure }: QuestionProps) => {
  const linesOf = (content: string | Run[], size: number, width: number, weight: Run['weight'] = 400) =>
    breakLines(measure, typeof content === 'string' ? [{ text: content, weight }] : content, size, width).length
  const method = text.results.method(question)
  const note = text.results.note(question)
  const head =
    linesOf(question.title, 11, TEXT_WIDTH, 600) * 15 +
    (method ? 3 + linesOf(methodRuns(method), 9, TEXT_WIDTH) * 14 : 0) +
    (3 + linesOf(text.results.turnout(question), 9, TEXT_WIDTH) * 14)
  const rows = question.rows.reduce(
    (height, row) =>
      height +
      ROW.padTop +
      linesOf(text.results.name(row), 9.5, nameWidth(question)) * ROW.line +
      ROW.padBottom +
      ROW.bar,
    0
  )
  // The column labels and the total take 22 each; the last 24 are slack.
  return head + 22 + rows + 22 + (note ? 6 + linesOf(note, 7.5, TEXT_WIDTH) * 11 : 0) <= CONTENT_HEIGHT - 24
}

const QuestionHead = ({ question, text, measure }: QuestionProps) => {
  const method = text.results.method(question)
  return (
    <View>
      <View style={styles.questionHead}>
        <Text style={styles.questionNumber}>{question.number}</Text>
        <Lines measure={measure} width={TEXT_WIDTH} style={styles.questionTitle}>
          {[{ text: question.title, weight: 600 }]}
        </Lines>
      </View>
      {method ? (
        <View style={styles.meta}>
          <Lines measure={measure} width={TEXT_WIDTH} style={styles.text}>
            {methodRuns(method)}
          </Lines>
        </View>
      ) : null}
      {question.status === 'canceled' ? null : (
        <View style={styles.meta}>
          <Lines measure={measure} width={TEXT_WIDTH} style={styles.text}>
            {text.results.turnout(question)}
          </Lines>
        </View>
      )}
    </View>
  )
}

const QuestionFoot = (props: QuestionProps) => {
  const { question, text, measure } = props
  const note = text.results.note(question)
  return (
    <View>
      <TotalLine {...props} />
      {question.status === 'empty' ? <Text style={[styles.tableNote, styles.note]}>{text.results.empty}</Text> : null}
      {note ? (
        <View style={styles.tableNote}>
          <Lines measure={measure} width={TEXT_WIDTH} style={styles.note}>
            {note}
          </Lines>
        </View>
      ) : null}
    </View>
  )
}

/** A question whose result is a sentence: its votes were discarded, or its tally cannot be read. */
const QuestionStatement = (props: QuestionProps) => {
  const { question, text, measure } = props
  const { canceled, unreadable } = text.results
  return (
    <View style={styles.question} wrap={false}>
      <QuestionHead {...props} />
      <View style={styles.statement}>
        <Lines measure={measure} width={TEXT_WIDTH} style={styles.text}>
          {question.status === 'canceled'
            ? [{ text: canceled.tag, weight: 600 }, { text: ` ${canceled.body}` }]
            : unreadable}
        </Lines>
      </View>
    </View>
  )
}

// Rows that stay with the head and with the total of a question split across pages.
const ROWS_KEPT = 2

const Question = ({
  continuation: { Probe, Continued },
  ...props
}: QuestionProps & { continuation: ReturnType<typeof createContinuation> }) => {
  const { question } = props
  if (isStatement(question)) return <QuestionStatement {...props} />

  const lines = question.rows.map((row, index) => <ResultLine key={index} {...props} row={row} />)
  if (lines.length <= ROWS_KEPT * 2 || fitsOnPage(props)) {
    return (
      <View style={styles.question} wrap={false}>
        <QuestionHead {...props} />
        <ColumnLabels {...props} />
        {lines}
        <QuestionFoot {...props} />
      </View>
    )
  }
  return (
    <View style={styles.question}>
      <View wrap={false}>
        <Probe id={question.number} />
        <QuestionHead {...props} />
        <ColumnLabels {...props} />
        {lines.slice(0, ROWS_KEPT)}
      </View>
      <Continued id={question.number}>
        <ColumnLabels {...props} continued />
      </Continued>
      {lines.slice(ROWS_KEPT, -ROWS_KEPT)}
      <View wrap={false}>
        {lines.slice(-ROWS_KEPT)}
        <QuestionFoot {...props} />
      </View>
    </View>
  )
}

// ----------------------------------------------------------------------------------------- verification and the rest

/** The public record of every question: a QR code for whoever holds the report on paper, and a link to click. */
const Verification = ({ report, text, measure }: VotingReportDocumentProps) => {
  const linked = report.questions.flatMap(({ number, explorerUrl }) => (explorerUrl ? [{ number, explorerUrl }] : []))
  // Rows of their own: react-pdf overlaps the lines of a wrapping row that a page break splits.
  const rows = Array.from({ length: Math.ceil(linked.length / CODES_PER_ROW) }, (_, index) => (
    <View key={index} style={styles.codes} wrap={false}>
      {linked.slice(index * CODES_PER_ROW, (index + 1) * CODES_PER_ROW).map(({ number, explorerUrl }) => (
        <View key={number} style={styles.code}>
          <Text style={styles.codeLabel}>{text.results.question(number)}</Text>
          <QrCode value={explorerUrl} size={CODE_SIZE} />
        </View>
      ))}
    </View>
  ))
  return (
    <View style={styles.section}>
      <View wrap={false}>
        <SectionTitle>{text.verification.title}</SectionTitle>
        <View style={[styles.body, styles.paragraph]}>
          <Lines measure={measure} width={TEXT_WIDTH} style={styles.text}>
            {text.verification.intro}
          </Lines>
        </View>
        {rows[0]}
      </View>
      {rows.slice(1)}
      {linked.map(({ number, explorerUrl }) => (
        <View key={number} style={styles.linkRow} wrap={false}>
          <Text style={styles.linkNumber}>{number}</Text>
          <Link src={explorerUrl} style={styles.link}>
            {explorerUrl}
          </Link>
        </View>
      ))}
    </View>
  )
}

const Technical = ({ text: { technical }, measure }: VotingReportDocumentProps) => (
  <Section title={technical.title} wrap={false}>
    <View style={styles.body}>
      <View style={styles.frameRule} />
      {technical.rows.map(({ label, value }, index) => (
        <View key={label}>
          <View style={styles.dataRow}>
            <Text style={styles.dataLabel}>{label}</Text>
            <Lines measure={measure} width={TEXT_WIDTH - DATA_LABEL_WIDTH} style={styles.dataValue}>
              {value}
            </Lines>
          </View>
          <RowRule last={index === technical.rows.length - 1} />
        </View>
      ))}
    </View>
  </Section>
)

/** What the issuer states and, beside it, where the organization signs. */
const Closing = ({ text: { scope, signature }, measure }: VotingReportDocumentProps) => (
  <View style={[styles.section, styles.closing]} wrap={false}>
    <View style={styles.closingScope}>
      <SectionTitle>{scope.title}</SectionTitle>
      {scope.paragraphs.map((paragraph) => (
        <View key={paragraph} style={styles.paragraph}>
          <Lines measure={measure} width={SCOPE_WIDTH} style={styles.text}>
            {paragraph}
          </Lines>
        </View>
      ))}
    </View>
    <View style={styles.closingSignature}>
      <SectionTitle>{signature.title}</SectionTitle>
      <View style={styles.signatureSpace} />
      <Text style={styles.signatureLabel}>{signature.sign}</Text>
      {signature.fields.map((field) => (
        <View key={field} style={styles.signatureField}>
          <Text style={styles.note}>{field}</Text>
          <View style={styles.signatureLine} />
        </View>
      ))}
    </View>
  </View>
)

/** The results report: the vote and its turnout, the results, how to verify them, and where the organization signs. */
export const VotingReportDocument = (props: VotingReportDocumentProps) => {
  const { report, text, language } = props
  const continuation = createContinuation()
  return (
    <Document
      title={`${text.title}. ${report.title}`}
      author='Vocdoni (Synergize SL)'
      subject={report.organization.name}
      language={language}
    >
      <Page size='A4' style={styles.page}>
        <RunningHead {...props} />
        <Footer {...props} />
        <Masthead {...props} />
        <Turnout {...props} />
        <Section title={text.results.title}>
          {report.questions.map((question) => (
            <Question key={question.number} {...props} question={question} continuation={continuation} />
          ))}
        </Section>
        <Verification {...props} />
        <Technical {...props} />
        <Closing {...props} />
      </Page>
    </Document>
  )
}
