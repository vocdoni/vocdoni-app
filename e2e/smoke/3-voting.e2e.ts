import { checkCheckbox, expect, fillPinInput, test } from '../helpers/fixtures'
import { openIdentifyModal, receiptCodes, voterScreen } from '../helpers/flows'
import { MailSubjects } from '../helpers/mailhog'
import { adminSession, codeWithResend, expectText, requireState, runPrefix, saveState, wrongCode } from './state'
import { createDraftFromCensus, openVoterAuthentication } from './wizard'

// docs/qa/voting.md, over the two-member census C7 made: free, since it is under 25 voters.

test.describe('voting', () => {
  test.describe(() => {
    test.use({ storageState: adminSession })

    test('V1 create and publish a vote', { tag: '@mutating' }, async ({ page }) => {
      const { census } = requireState('session', 'census')

      await createDraftFromCensus(page, census.name, `${runPrefix} vote`)
      const dialog = await openVoterAuthentication(page)
      await checkCheckbox(
        dialog
          .locator('[data-scope="checkbox"][data-part="root"]')
          .filter({ has: page.locator('input[value="memberNumber"]') })
      )
      await dialog
        .locator('[data-scope="radio-group"][data-part="item"]')
        .filter({ has: page.locator('input[value="email"]') })
        .click()
      await expect(dialog.getByText('Email', { exact: true })).toBeVisible()
      await dialog.getByRole('button', { name: 'Save', exact: true }).click()
      await expectText(page, 'Sign-in settings saved', 60_000)
      await expect(dialog).toBeHidden()

      await page.getByRole('button', { name: 'Publish', exact: true }).click()
      const review = page.getByRole('dialog')
      const primary = review.locator('[data-primary]')
      await expect(primary).toBeEnabled({ timeout: 60_000 })
      // Free: the review costs nothing and its primary publishes, with no payment step.
      await expect(primary).toHaveAttribute('data-primary', 'publish')
      await expect(review.getByText(/^Cost: €0[.,]00$/)).toBeVisible()
      await primary.click()
      await expect(review.getByText('Publishing the vote…').or(review.getByText('Vote published')).first()).toBeVisible(
        {
          timeout: 60_000,
        }
      )
      await expect(review.getByText('Vote published').first()).toBeVisible({ timeout: 180_000 })
      await page.waitForURL(/\/admin\/process\/[^/]+$/, { timeout: 180_000 })
      saveState({ processId: page.url().split('/').pop() })
    })
  })

  test('V2 vote with an email code', { tag: '@mutating' }, async ({ page }) => {
    const { processId, members } = requireState('processId', 'members')
    const m1 = members[0]

    await page.goto(`/processes/${processId}`)
    const identify = await openIdentifyModal(page)
    await identify.locator('input[name="memberNumber"]').fill(m1.memberNumber)
    // The email census also asks where to send the code.
    const contact = identify.locator('input[name="contact"]')
    if (await contact.count()) await contact.fill(m1.email)
    await checkCheckbox(identify)
    const requestedAt = new Date()
    await identify.getByRole('button', { name: 'Continue', exact: true }).click()

    const codeScreen = voterScreen(page, 'code')
    // The backend refuses another code within a minute of the last one, timed from when it sent it, so the wait has a
    // margin and a refused ask ("Please wait…") is tried again shortly after.
    let sentAt = requestedAt
    const sendAgain = async () => {
      let wait = sentAt.getTime() + 65_000 - Date.now()
      for (let attempt = 1; attempt <= 3; attempt++) {
        await page.waitForTimeout(Math.max(0, wait))
        const clickedAt = new Date()
        await codeScreen.getByText('Send it again', { exact: true }).click()
        const sent = await page
          .getByText("We've sent your code again.")
          .waitFor({ timeout: 10_000 })
          .then(
            () => true,
            () => false
          )
        if (sent) {
          sentAt = clickedAt
          return
        }
        wait = 10_000
      }
    }
    await expect(codeScreen.getByText('Enter the code we sent you')).toBeVisible({ timeout: 60_000 })
    const first = await codeWithResend(
      { to: m1.email, subject: MailSubjects.twoFactorChallenge, since: requestedAt },
      sendAgain
    )
    await fillPinInput(codeScreen, wrongCode(first))
    // Soft: a different refusal message fails the case, and the rest of it still runs.
    await expect.soft(page.getByText('The code is not correct. Check the digits and try again.')).toBeVisible({
      timeout: 30_000,
    })

    await sendAgain()
    await expect(page.getByText("We've sent your code again.")).toBeVisible()
    const second = await codeWithResend(
      { to: m1.email, subject: MailSubjects.twoFactorChallenge, since: sentAt },
      sendAgain
    )
    await fillPinInput(codeScreen, second)
    // The boxes submit themselves when they change to a full code. If the screen stays, "Continue" submits it as a
    // person would, unless a submit is still pending (the button is disabled) or the screen left meanwhile.
    const left = await codeScreen.waitFor({ state: 'hidden', timeout: 15_000 }).then(
      () => true,
      () => false
    )
    const submit = codeScreen.getByRole('button', { name: 'Continue', exact: true })
    if (!left && (await submit.isEnabled().catch(() => false))) {
      await submit.click({ timeout: 5_000 }).catch(() => undefined)
    }

    // The ballot: the screen's first choice is enabled once the voter is confirmed able to vote.
    const choice = page.locator('[data-testid="voter-screen"] input[type="radio"][value="0"]').first()
    await expect(choice).toBeEnabled({ timeout: 60_000 })
    await choice.check({ force: true })
    const recording = page.getByText("We're recording your vote").waitFor({ timeout: 60_000 })
    await page.getByTestId('voter-cast').click()
    await recording
    await expect(page.getByText('Vote cast. Thank you.')).toBeVisible({ timeout: 180_000 })
    const receipt = page.getByTestId('vote-receipt')
    const [voteId] = await receiptCodes(receipt)
    // The receipt links to the Explorer of this environment, the one E2 opens.
    await expect(receipt.locator(`a[href^="${process.env.EXPLORER_URL}/verify/"]`).first()).toBeVisible()
    saveState({ voteId })
  })
})
