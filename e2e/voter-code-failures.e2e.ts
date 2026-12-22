import type { Page } from '@playwright/test'
import { makeMembers } from './helpers/data'
import {
  authenticateVoterWithOtp,
  createAndPublishTwoFactorProcess,
  identifyWithContact,
  importMembers,
  openVoter,
  secondaryAction,
  signUpWithOrganization,
  voterScreen,
} from './helpers/flows'
import { expect, fillPinInput, test } from './helpers/fixtures'
import { MailSubjects, waitForCode } from './helpers/mailhog'

/**
 * A voter's wrong code and a code used in another session, on an email 2FA census.
 *
 * A wrong code is refused on the code screen and can be retried there. A used code is answered exactly
 * like a timed-out one, which no case waits for: the voter starts over. The cooldown (40103) is waited out, not tested.
 */
test.describe('voter code failures', () => {
  // The contract is the backend's code checks, which do not depend on the layout.
  test.beforeEach(async ({}, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium', 'runs in the chromium project only')
  })

  test('a wrong code is retried on the same screen; a code used in another session reads as expired and asks for a new one', async ({
    page,
    browser,
  }) => {
    const seed = String(Date.now()).slice(-6)
    const [member] = makeMembers(1, seed)

    // --- organizer -------------------------------------------------------
    await signUpWithOrganization(page, `Code Org ${seed}`)
    await importMembers(page, [member])
    const processId = await createAndPublishTwoFactorProcess(page, {
      title: `E2E codes ${seed}`,
      questions: [{ title: 'Do you approve?', choices: [{ label: 'Yes' }, { label: 'No' }] }],
      twoFactor: true,
    })
    expect(processId).toBeTruthy()

    // --- voters ----------------------------------------------------------
    const voters: Page[] = []
    const newVoter = async (): Promise<Page> => {
      const voter = await openVoter(browser, processId)
      voters.push(voter)
      return voter
    }

    // Clears the six boxes: the last one, then Backspace walks back through the rest.
    const clearPin = async (voter: Page): Promise<void> => {
      const inputs = voterScreen(voter, 'code').locator('input[data-scope="pin-input"][data-part="input"]')
      await inputs.last().click()
      for (let press = 0; press < 6; press++) await voter.keyboard.press('Backspace')
      for (let index = 0; index < 6; index++) await expect(inputs.nth(index)).toHaveValue('')
    }

    try {
      const firstSession = await newVoter()
      const requestedAt = new Date()
      await identifyWithContact(firstSession, member, member.email)
      const code = await waitForCode({ to: member.email, subject: MailSubjects.twoFactorChallenge, since: requestedAt })

      // A second session of the same voter, while the code is pending: it gets the same code, not a new one.
      const secondSession = await newVoter()
      await identifyWithContact(secondSession, member, member.email)

      // A wrong code is refused on the same screen, and the voter can type the right one.
      const wrong = code.slice(0, 5) + String((Number(code[5]) + 1) % 10)
      await fillPinInput(voterScreen(firstSession, 'code'), wrong)
      await expect(voterScreen(firstSession, 'code').getByRole('alert')).toContainText('not correct', {
        timeout: 60_000,
      })
      await clearPin(firstSession)
      await fillPinInput(voterScreen(firstSession, 'code'), code)
      await expect(voterScreen(firstSession, 'question')).toBeVisible({ timeout: 60_000 })

      // The first session used the code, so the second one's copy of it is spent.
      await fillPinInput(voterScreen(secondSession, 'code'), code)
      await expect(voterScreen(secondSession, 'code').getByRole('alert')).toContainText('code has expired', {
        timeout: 60_000,
      })

      // The backend refuses a new code within the cooldown of the last one's send (40103). The resend link is
      // the screen's only button outside the action bar, and it is enabled once that wait is over.
      const resend = voterScreen(secondSession, 'code').locator('button:not([data-scope="action-bar"] button)')
      await expect(resend).not.toHaveAttribute('aria-disabled', 'true')

      // Back to identify, for a new code.
      await secondaryAction(secondSession).click()
      await authenticateVoterWithOtp(secondSession, member)
    } finally {
      await Promise.all(voters.map((voter) => voter.context().close()))
    }
  })
})
