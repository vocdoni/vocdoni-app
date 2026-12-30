/**
 * PDF generator for manual inspection, driven by the SaaS API (new-model processes).
 * Usage:
 *   PROCESS_ID=<mongoId> AUTH_TOKEN=<jwt> [SAAS_URL=https://saas-api-dev.vocdoni.net] [REPORT_LANG=ca] \
 *     pnpm vitest run src/components/Process/VotingReportPdf/gen-pdf.test.tsx
 * Alternatively pass AUTH_EMAIL/AUTH_PASSWORD to log in instead of AUTH_TOKEN.
 * The process read is Bearer-authed; results are public.
 * Output: /tmp/gen-<id>.pdf  +  the report's figures, printed
 */
import { VocdoniApiClient } from '@vocdoni/api-client'
import fs from 'fs'
import { describe, it } from 'vitest'
import { createTestI18n } from '~src/test-utils'
import { canDownloadVotingReport, resolveReportResults } from './certificate-data'
import { renderVotingReportPdf } from './render-report'
import { buildVotingReport } from './report'

const PROCESS_ID = process.env.PROCESS_ID ?? ''
const SAAS_URL = process.env.SAAS_URL ?? 'https://saas-api-dev.vocdoni.net'
const LANGUAGE = process.env.REPORT_LANG ?? 'en'

const resolveToken = async (): Promise<string | undefined> => {
  if (process.env.AUTH_TOKEN) return process.env.AUTH_TOKEN
  if (process.env.AUTH_EMAIL && process.env.AUTH_PASSWORD) {
    const anonymous = new VocdoniApiClient({ apiUrl: SAAS_URL })
    const session = await anonymous.auth.login(process.env.AUTH_EMAIL, process.env.AUTH_PASSWORD)
    return session.token
  }
  return undefined
}

describe.skipIf(!PROCESS_ID)('PDF generator', () => {
  it(`generates PDF for ${PROCESS_ID}`, async () => {
    const common = JSON.parse(fs.readFileSync(`src/i18n/locales/${LANGUAGE}/common.json`, 'utf8'))
    const { t } = await createTestI18n({ lng: LANGUAGE, resources: { [LANGUAGE]: { common } } })
    const client = new VocdoniApiClient({ apiUrl: SAAS_URL, authToken: await resolveToken() })

    const election = await client.elections.get(PROCESS_ID)
    if (!canDownloadVotingReport(election)) throw new Error('The process has no final results yet')
    const results = await resolveReportResults(client, election, null)
    const report = buildVotingReport({ election, results, issuedAt: new Date() })
    console.log(JSON.stringify(report, null, 2))

    const blob = await renderVotingReportPdf(report, { t, language: LANGUAGE })
    const outPath = `/tmp/gen-${PROCESS_ID.slice(0, 12)}.pdf`
    fs.writeFileSync(outPath, Buffer.from(await blob.arrayBuffer()))
    console.log(`PDF written: ${outPath}`)
  }, 60000)
})
