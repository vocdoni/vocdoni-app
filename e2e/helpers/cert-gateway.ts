import { createHash, createPrivateKey, randomBytes, sign } from 'node:crypto'
import type { BrowserContext } from '@playwright/test'
import { saasApiUrl } from './stripe'

/**
 * A fake certificate gateway for the voter's browser: it answers the app's navigation to the gateway the way the
 * real one does, posting a signed assertion to the stack's api and redirecting back with the code or the error.
 */

// A test-only Ed25519 key derived from a fixed phrase. Its public half is in VOCDONI_CERT_GATEWAY_PUBLIC_KEYS
// (integration/docker-compose.ci.yml), so it only signs for this e2e stack.
const KEY_ID = 'e2e'
const PKCS8_ED25519_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex')
const seed = createHash('sha256').update('vocdoni-app e2e fake certificate gateway key v1').digest()
const privateKey = createPrivateKey({
  key: Buffer.concat([PKCS8_ED25519_PREFIX, seed]),
  format: 'der',
  type: 'pkcs8',
})

const sha256Hex = (data: string): string => createHash('sha256').update(data).digest('hex')

/**
 * What the gateway answers to the next navigation: a national ID it signs an assertion for, or a code the
 * backend never issued (the voter's browser redeems it and the backend refuses it).
 */
type CertGatewayAnswer = { nationalId: string } | { bogusCode: true }

type FakeCertGateway = {
  /** The gateway URLs the voter's browser navigated to, in order. */
  requests: URL[]
  /** Sets the answer for the next navigation to the gateway. */
  answerWith: (next: CertGatewayAnswer) => void
}

/** Intercepts the voter's navigations to the gateway on `context`. Call it on that context before the voter goes. */
export const fakeCertGateway = async (context: BrowserContext): Promise<FakeCertGateway> => {
  const requests: URL[] = []
  let next: CertGatewayAnswer | undefined

  await context.route(
    (url) => url.hostname.endsWith('.cert-gateway.test'),
    async (route) => {
      const answer = next
      next = undefined
      const url = new URL(route.request().url())
      requests.push(url)
      if (!answer) return route.abort()

      const processId = url.searchParams.get('processId') ?? ''
      const state = url.searchParams.get('state') ?? ''
      let fragment: string
      if ('bogusCode' in answer) {
        fragment = `certCode=${randomBytes(32).toString('base64url')}&state=${state}`
      } else {
        const body = JSON.stringify({
          processId,
          nationalId: answer.nationalId,
          documentType: 'DNI',
          provider: 'e2e',
          profile: 'e2e',
          certSha256: randomBytes(32).toString('hex'),
          codeChallenge: url.searchParams.get('codeChallenge'),
        })
        const at = Math.floor(Date.now() / 1000)
        const message = `cert-gateway-v1\n${at}\nPOST\n/cert-auth/assertions\n${sha256Hex(body)}`
        const signature = sign(null, Buffer.from(message), privateKey).toString('base64url')
        const response = await fetch(`${saasApiUrl()}/cert-auth/assertions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Cert-Gateway-Signature': `t=${at},k=${KEY_ID},v1=${signature}`,
          },
          body,
        })
        // These mean the fake's own request is wrong. The real gateway never shows them to a voter.
        if (response.status === 400 || response.status === 401) {
          throw new Error(`The api refused the fake gateway's assertion: ${response.status} ${await response.text()}`)
        }
        const data: { certCode?: string; error?: string } = await response.json().catch(() => ({}))
        fragment = data.certCode
          ? `certCode=${data.certCode}&state=${state}`
          : `certError=${data.error ?? 'backend_unavailable'}&ref=${randomBytes(16).toString('hex')}&state=${state}`
      }

      const returnUrl = url.searchParams.get('returnUrl') ?? ''
      await route.fulfill({
        contentType: 'text/html',
        body: `<script>location.replace(${JSON.stringify(`${returnUrl}#${fragment}`)})</script>`,
      })
    }
  )

  return {
    requests,
    answerWith: (answer) => {
      next = answer
    },
  }
}
