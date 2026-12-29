#!/usr/bin/env node
// Turns the smoke project's Playwright JSON report into a `qa-run` issue body shaped like
// .github/ISSUE_TEMPLATE/qa-run.md, and finds the open run issue it belongs to. .github/workflows/qa-smoke.yml runs it;
// it writes title.txt, body.md, existing.txt (the open issue's number) and failed.txt (failed cases) to --out.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'

// Checklist order of docs/qa; any other checklist with smoke cases follows, by name.
const CHECKLIST_ORDER = ['auth.md', 'census.md', 'voting.md', 'payg.md', 'oauth.md', 'explorer.md']
// `full` cases a run without an account starts with.
const STARTERS = new Set(['A1', 'A2'])
const CASE_HEADING = /^\*\*([A-Z]\d+)\. [^*]*\*\* `(smoke|full)`/gm

/**
 * The smoke cases of the checked-out commit's docs/qa, by checklist: the run is judged against the cases the deployed
 * app has, not the ones of the workflow's commit.
 */
export const readChecklists = (docsDir) =>
  readdirSync(docsDir)
    .filter((file) => file.endsWith('.md'))
    .sort((a, b) => {
      const rank = (file) => (CHECKLIST_ORDER.includes(file) ? CHECKLIST_ORDER.indexOf(file) : CHECKLIST_ORDER.length)
      return rank(a) - rank(b) || a.localeCompare(b)
    })
    .map((file) => ({
      file,
      cases: [...readFileSync(join(docsDir, file), 'utf8').matchAll(CASE_HEADING)]
        .filter(([, id, level]) => level === 'smoke' || STARTERS.has(id))
        .map(([, id, level]) => [id, level]),
    }))
    .filter(({ cases }) => cases.some(([, level]) => level === 'smoke'))

// Cases no workflow can run, with why.
const HUMAN_ONLY = { G7: 'needs a person (Google sign-in)' }

// `seq` is vocdoni-sequencer and `explorer` explorer-ng. vocdoni-infra's manifest-check parses this title.
const TITLE_PATTERN =
  /^QA (\w+) \S+ · app ([0-9a-f]+) · api ([0-9a-f]+)(?: · seq ([0-9a-f]+))?(?: · explorer ([0-9a-f]+))?/

const caseId = (title) => title.match(/^([A-Z]\d+)\b/)?.[1]

const formatDuration = (ms) => {
  const seconds = ms / 1000
  if (seconds < 60) return `${seconds.toFixed(1)} s`
  return `${Math.floor(seconds / 60)} min ${Math.round(seconds % 60)} s`
}

// The error's first line, plus the locator an expect() waited for: "toBeVisible() failed" alone says nothing.
const firstLine = (text = '') => {
  const lines = text
    // eslint-disable-next-line no-control-regex
    .replace(/\u001b\[[0-9;]*m/g, '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  const head = (lines[0] ?? 'no error message').replace(/^Error: /, '')
  const locator = lines.find((line) => line.startsWith('Locator: '))
  const line = locator ? `${head} — ${locator.slice('Locator: '.length)}` : head
  return line.length > 300 ? `${line.slice(0, 297)}...` : line
}

/** Every test of the report, by case id: its outcome, duration and first error line or skip reason. */
const collectResults = (report) => {
  const results = new Map()
  const walk = (suite) => {
    for (const spec of suite.specs ?? []) {
      const id = caseId(spec.title)
      if (!id) continue
      for (const test of spec.tests ?? []) {
        const runs = test.results ?? []
        const last = runs.at(-1)
        const duration = runs.reduce((sum, run) => sum + (run.duration ?? 0), 0)
        const annotations = [...(test.annotations ?? []), ...runs.flatMap((run) => run.annotations ?? [])]
        const skip = annotations.find((annotation) => annotation.type === 'skip')
        if (test.status === 'skipped' || last?.status === 'skipped') {
          results.set(id, { outcome: 'skipped', detail: skip?.description || 'skipped' })
        } else if (test.status === 'expected' || test.status === 'flaky') {
          const mail = annotations.find((annotation) => annotation.type === 'mail')
          results.set(id, {
            outcome: 'passed',
            duration,
            retried: test.status === 'flaky',
            mail: mail?.description,
          })
        } else {
          const error = last?.errors?.[0]?.message ?? last?.error?.message
          results.set(id, { outcome: 'failed', duration, detail: firstLine(error) })
        }
      }
    }
    for (const child of suite.suites ?? []) walk(child)
  }
  for (const suite of report.suites ?? []) walk(suite)
  return results
}

const caseLine = (id, level, result, lts) => {
  const label = `${id} \`${level}\``
  if (HUMAN_ONLY[id]) return `- [ ] ${label} — pending: ${HUMAN_ONLY[id]}`
  if (!result || (lts && result.outcome === 'skipped')) {
    return `- [ ] ${label} — ${lts ? 'pending: run by a person' : 'not run'}`
  }
  if (result.outcome === 'passed') {
    const notes = [formatDuration(result.duration), result.retried && 'after a retry', result.mail]
    return `- [x] ${label} — passed (${notes.filter(Boolean).join(', ')})`
  }
  if (result.outcome === 'skipped') return `- [ ] ${label} — skipped: ${result.detail}`
  return `- [ ] ${label} — failed: ${result.detail.replace(/`/g, "'")}`
}

const buildReport = ({ report, checklists, env, app, api, seq, explorer, runUrl, promotion, date = new Date() }) => {
  const results = collectResults(report)
  const lts = env.toLowerCase() === 'lts'
  const ENV = env.toUpperCase()
  const day = date.toISOString().slice(0, 10)
  const title = [
    `QA ${ENV} ${day}`,
    `app ${app.slice(0, 8)}`,
    `api ${api.slice(0, 8)}`,
    ...(seq ? [`seq ${seq.slice(0, 8)}`] : []),
    ...(explorer ? [`explorer ${explorer.slice(0, 8)}`] : []),
  ].join(' · ')

  const lines = [
    '## Environment',
    '',
    `- Env: ${ENV}`,
    `- App: \`${app}\``,
    `- API: \`${api}\``,
    ...(seq ? [`- Sequencer: \`${seq}\``] : []),
    ...(explorer ? [`- Explorer: \`${explorer}\``] : []),
    `- Run by: qa-smoke workflow ${runUrl}`,
    '',
    '## Scope',
    '',
    `- Level: smoke, automated${lts ? ' (read-only cases; the rest by a person)' : ''}`,
    `- Checklists: ${checklists.map(({ file }) => file.replace(/\.md$/, '')).join(', ')}`,
    ...(promotion ? [`- Promotion: ${promotion}`] : []),
    '',
    '## Results',
  ]
  let failed = 0
  const known = new Set()
  for (const { file, cases } of checklists) {
    lines.push('', `### [${file}](../blob/main/docs/qa/${file})`, '')
    for (const [id, level = 'smoke'] of cases) {
      known.add(id)
      // LTS has no account for the run, so the sign-up that sets one up is not part of it.
      if (lts && level !== 'smoke') continue
      const result = results.get(id)
      // On STG every automatable case runs, so a missing one means the specs and this list disagree.
      if (result?.outcome === 'failed' || (!lts && !result && !HUMAN_ONLY[id])) failed++
      lines.push(caseLine(id, level, result, lts))
    }
  }
  // Errors outside any test (a crashed worker, an unhandled rejection after the last test) and cases this list does
  // not know fail the run as well.
  const unknown = [...results.keys()].filter((id) => !known.has(id))
  const errors = (report.errors ?? []).map((error) => firstLine(error.message ?? error.value))
  if (unknown.length || errors.length) {
    lines.push('', '### Run problems', '')
    for (const id of unknown) lines.push(`- ${id}: not a \`smoke\` case of docs/qa`)
    for (const error of errors) lines.push(`- error outside the cases: ${error.replace(/`/g, "'")}`)
    failed += unknown.length + errors.length
  }
  lines.push('')
  if (lts) {
    const where = promotion ? ` (see the promotion PR: ${promotion})` : ''
    lines.push(`Run the \`full\` checklists in scope${where} and close this issue.`)
  } else {
    lines.push(
      'This issue stays open until a person runs the pending cases. Closing it as completed lets these commits reach LTS;',
      'if a failure must not ship, close it as not planned.'
    )
  }
  return { title, body: `${lines.join('\n')}\n`, failed }
}

// Two missing commits match; a missing one never matches a commit.
const shaMatches = (a = '', b = '') => (a && b ? a.startsWith(b) || b.startsWith(a) : a === b)

/** The open `qa-run` issue for the same environment and commits, if any (`gh issue list --json number,title`). */
const findExisting = (issues, { env, app, api, seq, explorer }) =>
  issues.find(({ title }) => {
    const match = title.match(TITLE_PATTERN)
    return (
      !!match &&
      match[1].toLowerCase() === env.toLowerCase() &&
      shaMatches(match[2], app.toLowerCase()) &&
      shaMatches(match[3], api.toLowerCase()) &&
      shaMatches(match[4], seq.toLowerCase()) &&
      shaMatches(match[5], explorer.toLowerCase())
    )
  })?.number

const main = () => {
  const { values } = parseArgs({
    options: {
      results: { type: 'string' },
      env: { type: 'string' },
      app: { type: 'string' },
      api: { type: 'string' },
      seq: { type: 'string', default: '' },
      explorer: { type: 'string', default: '' },
      'run-url': { type: 'string' },
      promotion: { type: 'string', default: '' },
      docs: { type: 'string', default: 'docs/qa' },
      'open-issues': { type: 'string' },
      out: { type: 'string' },
    },
  })
  for (const required of ['results', 'env', 'app', 'api', 'run-url', 'out']) {
    if (!values[required]) throw new Error(`--${required} is required`)
  }
  // A run that crashed before writing its report still records an issue: every case then reads "not run".
  let report = { suites: [] }
  try {
    report = JSON.parse(readFileSync(values.results, 'utf8'))
  } catch (error) {
    console.error(`No readable report at ${values.results}: ${error.message}`)
  }
  const checklists = readChecklists(values.docs)
  // The cases come from the app commit: one without Explorer cases must not vouch for the Explorer.
  if (!checklists.some(({ file }) => file === 'explorer.md')) values.explorer = ''
  const { title, body, failed } = buildReport({
    report,
    checklists,
    env: values.env,
    app: values.app,
    api: values.api,
    seq: values.seq,
    explorer: values.explorer,
    runUrl: values['run-url'],
    promotion: values.promotion,
  })
  const issues = values['open-issues'] ? JSON.parse(readFileSync(values['open-issues'], 'utf8')) : []
  const existing = findExisting(issues, values)
  const failedCount = failed + (report.suites.length === 0 ? 1 : 0)

  mkdirSync(values.out, { recursive: true })
  writeFileSync(join(values.out, 'title.txt'), `${title}\n`)
  writeFileSync(join(values.out, 'body.md'), body)
  writeFileSync(join(values.out, 'existing.txt'), existing ? `${existing}\n` : '')
  writeFileSync(join(values.out, 'failed.txt'), `${failedCount}\n`)
  console.log(`${title}\nexisting issue: ${existing ?? 'none'}, failed cases: ${failedCount}`)
}

main()
