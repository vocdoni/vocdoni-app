import { isValidElement, type ReactElement, type ReactNode } from 'react'
import en from '~i18n/locales/en/common.json'
import { createTestI18n } from '~src/test-utils'
import { createElection, createQuestion, createQuestionResults, createResults } from './__fixtures__'
import type { Measurer } from './measure'
import { VotingReportDocument } from './pdf-document'
import { buildVotingReport } from './report'
import { createReportFormat } from './report-format'
import { createReportText } from './report-text'

type Style = Record<string, unknown>
type Drawn = { type: string; text: string; style: Style }

const flatStyle = (style: unknown): Style =>
  Array.isArray(style) ? Object.assign({}, ...style.map(flatStyle)) : ((style ?? {}) as Style)

const textOf = (node: ReactNode): string => {
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children)
  return typeof node === 'string' || typeof node === 'number' ? String(node) : ''
}

/** Every react-pdf node the document draws, with its components resolved. */
const drawnNodes = (node: ReactNode): Drawn[] => {
  if (Array.isArray(node)) return node.flatMap(drawnNodes)
  if (!isValidElement<{ children?: ReactNode; style?: unknown }>(node)) return []
  const { type, props } = node as ReactElement<{ children?: ReactNode; style?: unknown }>
  if (typeof type === 'function') return drawnNodes((type as (props: unknown) => ReactNode)(props))
  return [
    { type: String(type), text: textOf(props.children), style: flatStyle(props.style) },
    ...drawnNodes(props.children),
  ]
}

// Close enough to tell what fits: the real measure is covered by the layout test.
const measure: Measurer = (text, size) => text.length * size * 0.5

const draw = async (
  election: Parameters<typeof createElection>[0] = {},
  results: Parameters<typeof createResults>[0] = {}
) => {
  const { t } = await createTestI18n({ resources: { en: { common: en } } })
  const report = buildVotingReport({
    election: createElection(election),
    results: createResults(results),
    organizationName: 'Associació Demo',
    issuedAt: new Date('2026-01-03T10:00:00Z'),
  })
  const format = createReportFormat(t, 'en', 'UTC')
  const text = createReportText(report, t, format)
  const nodes = drawnNodes(
    <VotingReportDocument report={report} text={text} format={format} measure={measure} language='en' />
  )
  return { nodes, texts: nodes.filter(({ type }) => type === 'TEXT') }
}

describe('VotingReportDocument', () => {
  it('states the vote, its results, how to verify them and where to sign', async () => {
    const texts = (await draw()).texts.map(({ text }) => text)

    for (const expected of [
      'Results report',
      'Annual vote',
      'Associació Demo',
      'Turnout',
      'Results',
      'Board continuity proposal',
      'Verification',
      'Technical data',
      'Scope',
      'Signature of the organization',
    ]) {
      expect(texts).toContain(expected)
    }
  })

  it('draws every option alike: which of them wins is for the organization to say', async () => {
    const names = ['Leader', 'Second', 'Third', 'Nobody']
    const { nodes, texts } = await draw(
      { questions: [createQuestion({ choices: names.map((name, value) => ({ title: { default: name }, value })) })] },
      { questions: [createQuestionResults({ voteCount: 8, results: [['5', '2', '1', '0']] })] }
    )
    // The weight of a name sits on a text inside its text, so every one of them counts.
    const stylesOf = (values: string[]) =>
      values.map((value) => texts.filter(({ text }) => text === value).map(({ style }) => style))
    const distinct = (styles: unknown[]) => new Set(styles.map((style) => JSON.stringify(style))).size

    expect(stylesOf(names)[0].length).toBeGreaterThan(0)
    expect(distinct(stylesOf(names))).toBe(1)
    expect(distinct(stylesOf(['62.50%', '25.00%', '12.50%', '0.00%']))).toBe(1)

    const rows = ['Leader562.50%', 'Second225.00%', 'Third112.50%', 'Nobody00.00%'].map((row) =>
      nodes.filter(({ type, text }) => type === 'VIEW' && text === row).map(({ style }) => style)
    )
    expect(rows[0].length).toBeGreaterThan(0)
    expect(distinct(rows)).toBe(1)

    // The bars differ in nothing but their length.
    const bars = nodes.filter(({ style }) => typeof style.width === 'string' && style.backgroundColor)
    expect(bars.map(({ style }) => style.width)).toEqual(['62.5%', '25%', '12.5%'])
    expect(distinct(bars.map(({ style }) => ({ ...style, width: undefined })))).toBe(1)
  })

  it('says what happened to a canceled question, without figures', async () => {
    const canceled = createQuestion({ id: 'question-2', title: { default: 'Second' }, status: 'CANCELED' })
    const texts = (await draw({ questions: [createQuestion(), canceled] })).texts.map(({ text }) => text)
    const after = texts.slice(texts.indexOf('Second'), texts.indexOf('Verification'))

    expect(after).toContain('Canceled question. The votes cast were discarded. There are no results.')
    expect(after.join(' ')).not.toContain('Total')
  })

  it('gives each question a code and a link to its own public record', async () => {
    const second = createQuestion({ id: 'question-2', upstreamId: 'a'.repeat(40) })
    const { nodes } = await draw({ questions: [createQuestion(), second] })
    const links = nodes.filter(({ type }) => type === 'LINK').map(({ text }) => text)

    expect(links).toHaveLength(2)
    expect(links[1]).toContain('a'.repeat(40))
  })
})
