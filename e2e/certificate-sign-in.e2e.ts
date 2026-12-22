import type { Page } from '@playwright/test'
import { fakeCertGateway } from './helpers/cert-gateway'
import { dniFor, makeMembers, type TestMember } from './helpers/data'
import {
  castVote,
  createAndPublishTwoFactorProcess,
  importMembers,
  openIdentifyModal,
  signUpWithOrganization,
  voterScreen,
} from './helpers/flows'
import { checkCheckbox, expect, fillPinInput, prepareContext, test } from './helpers/fixtures'
import { MailSubjects, waitForCode } from './helpers/mailhog'

/**
 * Voting on a census that authenticates members by digital certificate. e2e/helpers/cert-gateway.ts stands in for the
 * gateway; the backend checks its signature and issues the code for real.
 */
test.describe('voting with a digital certificate census', () => {
  // The contract is the sign-in, which does not depend on the layout.
  test.beforeEach(async ({}, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium', 'runs in the chromium project only')
  })

  /** An organizer's published certificate census of three members, with national IDs and emails. */
  const setUp = async (page: Page, twoFactor: boolean) => {
    const seed = String(Date.now()).slice(-6)
    const members = makeMembers(3, seed).map((member, index): TestMember & { nationalId: string } => ({
      ...member,
      nationalId: dniFor(10_000_000 + index),
    }))
    await signUpWithOrganization(page, `Certificate Org ${seed}`)
    await importMembers(page, members)
    const processId = await createAndPublishTwoFactorProcess(page, {
      title: `E2E certificate ${seed}`,
      questions: [{ title: 'Do you approve?', choices: [{ label: 'Yes' }, { label: 'No' }] }],
      certAuth: true,
      twoFactor,
    })
    return { processId, members }
  }

  test('a voter with a certificate is refused, retries and signs in, then votes', async ({ page, browser }) => {
    const { processId, members } = await setUp(page, false)

    const voterContext = await browser.newContext()
    await prepareContext(voterContext)
    const gateway = await fakeCertGateway(voterContext)
    const voter = await voterContext.newPage()

    try {
      await voter.goto(`/processes/${processId}`)
      const screen = await openIdentifyModal(voter)

      // A certificate outside the census: the gateway's refusal, with its support reference.
      gateway.answerWith({ nationalId: dniFor(99_999_990) })
      await checkCheckbox(screen)
      await screen.locator('button[type="submit"]').click()
      await expect(voterScreen(voter, 'identify').getByRole('alert')).toContainText("isn't in the census", {
        timeout: 60_000,
      })
      await expect(voterScreen(voter, 'identify')).toContainText(/Support reference: [0-9a-f]{32}/)
      expect(voter.url()).not.toContain('certError')

      const [first] = gateway.requests
      expect(first.hostname).toMatch(/^[a-z2-7]{26}\.cert-gateway\.test$/)
      expect(first.port).toBe('15140')
      expect(first.pathname).toBe('/v1/auth')
      expect(first.searchParams.get('processId')).toBe(processId)
      expect(first.searchParams.get('returnUrl')).toMatch(new RegExp(`/processes/${processId}$`))
      expect(first.searchParams.get('state')).toMatch(/^[\w-]{22}$/)
      expect(first.searchParams.get('codeChallenge')).toMatch(/^[\w-]{43}$/)

      const primary = voterScreen(voter).locator('[data-scope="action-bar"] [data-part="primary"] button')

      // A code the backend never issued: refused, and the retry asks the gateway again on a new host.
      gateway.answerWith({ bogusCode: true })
      await primary.click()
      await expect(voterScreen(voter, 'identify').getByRole('alert')).toContainText(
        'Your certificate sign-in expired',
        {
          timeout: 60_000,
        }
      )
      expect(gateway.requests[1].hostname).not.toBe(first.hostname)

      // A member's certificate signs in straight away: no 2FA on this census.
      gateway.answerWith({ nationalId: members[0].nationalId })
      await primary.click()
      await expect(voterScreen(voter, 'question')).toBeVisible({ timeout: 60_000 })
      expect(voter.url()).not.toContain('certCode')

      await castVote(voter, 0)
    } finally {
      await voterContext.close()
    }
  })

  test('a voter with a certificate is asked for the email, then the emailed code', async ({ page, browser }) => {
    const { processId, members } = await setUp(page, true)
    const [member] = members

    const voterContext = await browser.newContext()
    await prepareContext(voterContext)
    const gateway = await fakeCertGateway(voterContext)
    const voter = await voterContext.newPage()

    try {
      await voter.goto(`/processes/${processId}`)
      const screen = await openIdentifyModal(voter)

      gateway.answerWith({ nationalId: member.nationalId })
      await checkCheckbox(screen)
      await screen.locator('button[type="submit"]').click()

      // The certificate names the voter but not the contact the one-time code goes to.
      const identify = voterScreen(voter, 'identify')
      await expect(identify.locator('input[type="email"]')).toBeVisible({ timeout: 60_000 })
      await identify.locator('input[type="email"]').fill(member.email)

      const requestedAt = new Date()
      await identify.locator('button[type="submit"]').click()
      await expect(voterScreen(voter, 'code')).toBeVisible({ timeout: 60_000 })

      const code = await waitForCode({
        to: member.email,
        subject: MailSubjects.twoFactorChallenge,
        since: requestedAt,
      })
      await fillPinInput(voterScreen(voter, 'code'), code)
      await expect(voterScreen(voter, 'question')).toBeVisible({ timeout: 60_000 })

      await castVote(voter, 0)
    } finally {
      await voterContext.close()
    }
  })
})
