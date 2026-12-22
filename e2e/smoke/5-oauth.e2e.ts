import { expect, prepareContext, test } from '../helpers/fixtures'
import { requireState } from './state'

// docs/qa/oauth.md. G7 needs a person signing in to Google: the run reports it as pending, it has no test here.

const api = (process.env.SAAS_URL ?? '').replace(/\/$/, '')

// A PKCE verifier's S256 challenge has the shape the API checks: 43 base64url characters.
const codeChallenge = () =>
  Buffer.from(crypto.getRandomValues(new Uint8Array(32)))
    .toString('base64url')
    .slice(0, 43)

// The checklist describes the OIDC flow; until an environment serves it, its cases skip with the reason in the issue.
let oidc: Promise<number> | undefined
const skipWithoutOidc = async () => {
  oidc ??= fetch(`${api}/oauth/google/start`, { method: 'POST', body: '{}' }).then((response) => response.status)
  const status = await oidc
  test.skip(status === 404, `OIDC not deployed on this environment: POST /oauth/google/start answered ${status}`)
}

test.describe('oauth', () => {
  test.beforeEach(skipWithoutOidc)

  test('G0 the API is configured', async ({ request }) => {
    const response = await request.post(`${api}/oauth/google/start`, { data: { codeChallenge: codeChallenge() } })
    expect(response.status(), `POST /oauth/google/start answered ${response.status()}: ${await response.text()}`).toBe(
      200
    )
    const body = await response.text()
    const match = body.match(/https:\/\/accounts\.google\.com\/[^"\s]+/)
    expect(match, `no Google URL in ${body}`).not.toBeNull()
    const url = new URL(JSON.parse(`"${match![0]}"`))
    expect(url.searchParams.get('redirect_uri')).toBe(`${api}/oauth/google/callback`)
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    expect(url.searchParams.get('scope')).toBe('openid email profile')
  })

  test('G10 revisiting the callback', async ({ page, browser }) => {
    const { session } = requireState('session', 'organization')

    await page.goto('/en/account/oauth/callback')
    const toast = page.locator('[data-scope="toast"][data-part="root"][data-type="error"]')
    await expect(toast).toContainText(/too long/i)
    await page.waitForURL(/\/account\/signin/)

    // A context made by hand does not get the project's baseURL.
    const signedIn = await browser.newContext({ storageState: session, baseURL: process.env.APP_URL })
    await prepareContext(signedIn)
    const admin = await signedIn.newPage()
    await admin.goto('/en/account/oauth/callback')
    await admin.waitForURL(/\/admin(\/|$)/)
    await expect(admin.locator('[data-scope="toast"][data-part="root"]')).toHaveCount(0)
    await signedIn.close()
  })

  test('G13 retired sign-in endpoints', async ({ request }) => {
    for (const path of ['/oauth/login', '/auth/oauth']) {
      const response = await request.post(`${api}${path}`)
      const body = await response.text()
      expect(response.status(), `POST ${path} answered ${response.status()}: ${body}`).toBe(410)
      expect(JSON.parse(body).code, `POST ${path} answered ${body}`).toBe(40188)
    }
  })
})
