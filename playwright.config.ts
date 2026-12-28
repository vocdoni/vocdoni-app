import { randomBytes } from 'node:crypto'
import { defineConfig, devices, type PlaywrightTestConfig } from '@playwright/test'

// End-to-end suite: drives a real browser against the production SSR bundle
// (`pnpm serve:ssr`), pointed at the disposable full stack booted by
// scripts/integration-stack.sh. See e2e/README.md.
//
// These tests are intentionally NOT part of `pnpm test`: they need docker, a
// live chain and several minutes. `*.e2e.ts` also falls outside vitest's default
// `**/*.{test,spec}.*` glob, so the two suites cannot collide.

const appPort = Number(process.env.INTEGRATION_APP_PORT || 3000)
const baseURL = process.env.APP_URL || `http://localhost:${appPort}`
const saasUrl = process.env.SAAS_URL || `http://localhost:${process.env.INTEGRATION_HOST_PORT || 8080}`

// Remote mode (E2E_REMOTE=1) runs the `smoke` project against a deployed environment: APP_URL, SAAS_URL and
// EXPLORER_URL as given, no local server. See e2e/README.md, "Against a deployed environment".
const remote = process.env.E2E_REMOTE === '1'
if (remote) {
  if (!process.env.APP_URL || !process.env.SAAS_URL || !process.env.EXPLORER_URL)
    throw new Error('E2E_REMOTE=1 needs APP_URL, SAAS_URL and EXPLORER_URL')
  // Checked before any case runs, so a run with no readable inbox never submits a real sign-up.
  const inbox = process.env.E2E_INBOX
  if (inbox !== 'qamail' && inbox !== 'mailtm') throw new Error('E2E_REMOTE=1 needs E2E_INBOX=qamail or mailtm')
  if (inbox === 'qamail' && !process.env.QA_MAIL_READ_TOKEN)
    throw new Error('E2E_INBOX=qamail needs QA_MAIL_READ_TOKEN')
  // Set once here, before the workers fork, so a worker restarted after a failure keeps the run's names and mailboxes.
  process.env.QA_SMOKE_RUN_ID ||= process.env.GITHUB_RUN_ID || new Date().toISOString().replace(/\D/g, '').slice(0, 14)
  process.env.E2E_MAILTM_SECRET ||= randomBytes(16).toString('hex')
}

const localProjects: PlaywrightTestConfig['projects'] = [
  {
    name: 'chromium',
    testIgnore: 'smoke/**',
    use: { ...devices['Desktop Chrome'] },
  },
  {
    // The same specs again, emulated as a phone: most voters are on one, and
    // the app is a different UI below `md`. Pixel rather than iPhone because
    // its `defaultBrowserType` is chromium — no second browser download in CI.
    name: 'mobile-chrome',
    testIgnore: 'smoke/**',
    use: { ...devices['Pixel 7'] },
  },
]

// The checklists' smoke cases (docs/qa), in checklist order: each file starts from what the previous one left.
const remoteProjects: PlaywrightTestConfig['projects'] = [
  {
    name: 'smoke',
    testMatch: 'smoke/**/*.e2e.ts',
    use: { ...devices['Desktop Chrome'] },
  },
]

const config = defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  // The journeys are long by nature (a real signup, a real on-chain publish, a
  // real vote). Budget accordingly rather than chasing flaky timeouts.
  timeout: 5 * 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  // A retry against a deployed environment would sign up and write a second time.
  retries: process.env.CI && !remote ? 1 : 0,
  // Serial: both flows register users and publish on-chain processes against a
  // single shared backend. Parallel workers would contend for the same MailHog
  // inbox and the same faucet.
  workers: 1,
  reporter: process.env.CI ? [['html', { open: 'never' }], ['list']] : [['list']],
  use: {
    baseURL,
    // Bounded per-action and per-navigation budgets. Without them both default
    // to "no limit", so a single stuck click consumes the whole test timeout
    // and the failure reports as an unhelpful "test timeout exceeded" from
    // whatever ran last — instead of naming the action that never completed.
    // Individual slow steps (publishing on-chain, casting a vote) pass their
    // own longer timeout at the call site.
    actionTimeout: 30_000,
    navigationTimeout: 60_000,
    // Remote runs never retry, so their only trace is the failed attempt's.
    trace: remote ? 'retain-on-failure' : 'on-first-retry',
    video: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: remote ? remoteProjects : localProjects,
  webServer: {
    // Serves dist/, so `pnpm build` must have run first (integration-stack.sh
    // `run` and the CI workflow both do it as an explicit step).
    command: 'pnpm serve:ssr',
    url: baseURL,
    // Never reuse a server that is already listening, not even locally.
    //
    // The SSR bundle is loaded into memory at boot while client assets are
    // served from disk with content-hashed names, so a server left running
    // across a `pnpm build` emits HTML pointing at chunks that no longer
    // exist. The page then renders (SSR still works) but never hydrates, and
    // every click silently does nothing — which looks exactly like an app bug
    // and cost real debugging time. Booting takes about a second; a stale
    // server is never worth it. If port 3000 is busy, this fails loudly.
    reuseExistingServer: false,
    timeout: 120_000,
    stdout: 'pipe',
    stderr: 'pipe',
    env: {
      NODE_ENV: 'production',
      PORT: String(appPort),
      APP_URL: baseURL,
      SAAS_URL: saasUrl,
      // No such host exists: e2e/helpers/cert-gateway.ts answers navigations to it. The app ignores a gateway
      // that is not an https origin.
      CERT_GATEWAY_URL: 'https://cert-gateway.test:15140',
      VOCDONI_ENVIRONMENT: 'dev',
      // Every third-party integration is disabled when its key is empty (see
      // buildAppEnv in src/app-env-build.ts). Keep them empty so no test run
      // phones home to Plausible/PostHog/Crisp, and so no external script
      // can slow down or block the page.
      PLAUSIBLE_DOMAIN: '',
      POSTHOG_KEY: '',
      CRISP_WEBSITE_ID: '',
      ANALYTICS_CLIENT_ID: '',
      // On by default, pinned so a QUESTION_BY_QUESTION=false in the shell cannot hide the switch
      // question-by-question-voting.e2e.ts needs.
      QUESTION_BY_QUESTION: 'true',
      // Only in Stripe mode (INTEGRATION_STRIPE_SECRET_KEY set, see integration/README.md) does the
      // app get a publishable key, so the checkout spec can reach Stripe. Otherwise it stays empty
      // and payments stay off in the default suite.
      STRIPE_PUBLIC_KEY: process.env.INTEGRATION_STRIPE_SECRET_KEY
        ? process.env.INTEGRATION_STRIPE_PUBLIC_KEY || ''
        : '',
    },
  },
})

// A deployed environment is already served: no local app to start.
if (remote) delete config.webServer

export default config
