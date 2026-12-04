import { makeMembers, uniqueEmail } from './helpers/data'
import {
  authenticateVoterWithOtp,
  createAndPublishTwoFactorProcess,
  endVote,
  importMembers,
  openIdentifyModal,
  pauseVote,
  receiptCodes,
  resumeVote,
  signUpWithOrganization,
  submitBallot,
  voterScreen,
  waitForHydration,
} from './helpers/flows'
import { checkCheckbox, expect, prepareContext, test } from './helpers/fixtures'
import { inboxFor, MailSubjects } from './helpers/mailhog'

/**
 * Flow 8: the all-at-once voter journey, end to end, with the screens the other specs skip.
 *
 * Email 2FA census of two single-choice questions. An outsider who is not in the census gets no code mailed; the voter
 * walks welcome, both questions, review, "Change" on the first question, cast and the receipt; identifies again after
 * a reload for the already-voted screen and the provisional results; a second member sees the paused screen and is
 * moved on when the organiser resumes; the end brings the closed screen, the final results, and a storage-less device
 * that checks the vote after the end and gets the same receipt codes. The voter's page polls the process every 30
 * seconds with jitter, so every "auto" wait gives it 90.
 */

/** A screen follows the organiser's change with no reload: one poll, with its jitter, and some slack. */
const AUTO = { timeout: 90_000 }

const QUESTIONS = [
  { title: 'First question', choices: [{ label: 'Agree first' }, { label: 'Disagree first' }] },
  { title: 'Second question', choices: [{ label: 'Agree second' }, { label: 'Disagree second' }] },
] as [
  { title: string; choices: [{ label: string }, { label: string }] },
  { title: string; choices: [{ label: string }, { label: string }] },
]

test.describe('the all-at-once voter journey', () => {
  // Signup, publish, a vote, a second identification, a pause and the end with its count.
  test.setTimeout(25 * 60_000)

  test('an outsider gets no code, a member votes and changes an answer, and the vote is checked after the end', async ({
    page,
    browser,
  }) => {
    const seed = String(Date.now()).slice(-6)
    const members = makeMembers(3, seed)
    const [first, second] = members

    // --- 1. organiser ------------------------------------------------------
    await signUpWithOrganization(page, `Journey Org ${seed}`)
    await importMembers(page, members)
    const processId = await createAndPublishTwoFactorProcess(page, {
      title: `E2E journey ${seed}`,
      questions: QUESTIONS,
      voterResults: true,
    })
    expect(processId).toBeTruthy()

    // --- 1b. an outsider is refused, and no code is mailed to them -----------
    // A genuinely unique address, not a member's: `makeMembers` seeds addresses from the last 6 digits of Date.now(),
    // which repeat against the same MailHog inbox, and the inbox check below has no `since` filter.
    const stranger = { memberNumber: '000000-not-a-member', email: uniqueEmail('stranger') }
    const strangerContext = await browser.newContext()
    await prepareContext(strangerContext)
    try {
      const outsider = await strangerContext.newPage()
      await outsider.goto(`/processes/${processId}`)

      const screen = await openIdentifyModal(outsider)
      await screen.locator('input[name="memberNumber"]').fill(stranger.memberNumber)
      await screen.locator('input[name="contact"]').fill(stranger.email)
      await checkCheckbox(screen)
      await screen.locator('button[type="submit"]').click()

      // The voter is told nobody matches, with every field marked and none named.
      await expect(screen.getByText(/found no one with these details/i).first()).toBeVisible({ timeout: 30_000 })
    } finally {
      await strangerContext.close()
    }

    const voterContext = await browser.newContext()
    await prepareContext(voterContext)
    const voter = await voterContext.newPage()
    const secondContext = await browser.newContext()
    await prepareContext(secondContext)
    const secondVoter = await secondContext.newPage()

    /** Picks the ballot value on the question on display and moves on. */
    const answer = async (value: number) => {
      const question = voterScreen(voter, 'question')
      // The fields stay disabled until the SDK reports the voter able to vote, which can land after identification.
      await expect(question.locator('input[type="radio"]').first()).toBeEnabled({ timeout: 60_000 })
      await question.locator(`input[type="radio"][value="${value}"]`).check({ force: true })
      await voter.getByTestId('voter-continue').click()
    }

    try {
      // --- 2. welcome, both questions, review, change, cast ------------------
      await voter.goto(`/processes/${processId}`)
      await authenticateVoterWithOtp(voter, first)
      // The member's code mail went into the same queue later, so a mail to the outsider would have arrived by now.
      const strangerInbox = await inboxFor(stranger.email)
      expect(strangerInbox.filter((mail) => mail.subject.includes(MailSubjects.twoFactorChallenge))).toHaveLength(0)

      await voterScreen(voter, 'welcome').locator('[data-scope="action-bar"] button').first().click()
      await answer(0)
      await answer(0)
      const review = voterScreen(voter, 'review')
      await expect(review).toBeVisible({ timeout: 30_000 })
      await expect(review).toContainText('Agree first')

      // "Change" on question 1 goes back to its ballot; "Continua" returns to the review with the new answer.
      await review.getByRole('button', { name: /^Change your answer to First question$/ }).click()
      await expect(voterScreen(voter, 'question')).toBeVisible()
      await answer(1)
      await expect(voterScreen(voter, 'review')).toBeVisible({ timeout: 30_000 })
      await expect(voterScreen(voter, 'review')).toContainText('Disagree first')

      await submitBallot(voter)
      const castCodes = await receiptCodes(voter.getByTestId('vote-receipt'))
      expect(castCodes).toHaveLength(2)

      // --- 3. identify again: the vote is on chain, and the results are provisional
      // A voter's CSP session does not survive a reload.
      await voter.reload()
      await authenticateVoterWithOtp(voter, first, 'alreadyVoted')
      expect(await receiptCodes(voterScreen(voter, 'alreadyVoted'))).toEqual(castCodes)
      await voterScreen(voter, 'alreadyVoted')
        .getByRole('button', { name: /^Show the results$/ })
        .click()
      const results = voterScreen(voter, 'results')
      await expect(results).toBeVisible()
      await expect(results.getByRole('heading', { level: 1, name: 'Provisional results' })).toBeVisible()
      await expect(voter.getByTestId('process-vote-count')).toContainText(/^1\b/, { timeout: 120_000 })
      await results
        .locator('[data-scope="action-bar"]')
        .getByRole('button', { name: /^Back$/ })
        .click()
      await expect(voterScreen(voter, 'alreadyVoted')).toBeVisible()

      // --- 4. paused: a second member waits, and moves on by itself on resume
      await pauseVote(page, processId)
      await secondVoter.goto(`/processes/${processId}`)
      await authenticateVoterWithOtp(secondVoter, second, 'paused')
      await resumeVote(page, processId)
      await expect(voterScreen(secondVoter, 'welcome')).toBeVisible(AUTO)

      // --- 5. the end: closed, then the final results -------------------------
      await endVote(page, processId)
      await expect(voterScreen(voter, 'closed')).toBeVisible(AUTO)
      await voterScreen(voter, 'closed')
        .getByRole('button', { name: /^Show the results$/ })
        .click()
      await expect(voterScreen(voter, 'results')).toBeVisible()
      // The chain marks every tally final a little after the end; until then the heading says it is counting.
      await expect(voterScreen(voter, 'results').getByRole('heading', { level: 1, name: 'Final results' })).toBeVisible(
        {
          timeout: 180_000,
        }
      )

      // --- 6. another device checks the vote after the end: same receipt codes ---
      // No storage, so no CSP session: the closed screen offers the check, which identifies again.
      const afterEndContext = await browser.newContext()
      await prepareContext(afterEndContext)
      try {
        const afterEnd = await afterEndContext.newPage()
        await afterEnd.goto(`/processes/${processId}`)
        await expect(voterScreen(afterEnd, 'closed')).toBeVisible({ timeout: 60_000 })

        const checkVote = afterEnd.getByTestId('voter-check-vote')
        await waitForHydration(checkVote, 30_000)
        await checkVote.click()
        await authenticateVoterWithOtp(afterEnd, first, 'alreadyVoted')
        expect(await receiptCodes(voterScreen(afterEnd, 'alreadyVoted'))).toEqual(castCodes)
      } finally {
        await afterEndContext.close()
      }
    } finally {
      await secondContext.close()
      await voterContext.close()
    }
  })
})
