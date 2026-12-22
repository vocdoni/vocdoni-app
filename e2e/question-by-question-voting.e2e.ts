import { makeMembers } from './helpers/data'
import {
  abstain,
  castOpenQuestion,
  closeQuestion,
  createAndPublishTwoFactorProcess,
  endVote,
  identifyWithMemberNumber,
  importMembers,
  openQuestion,
  previousQuestion,
  receiptCodes,
  signUpWithOrganization,
  summaryResults,
  summaryVote,
  trackSignBatches,
  voterScreen,
  waitForHydration,
  walkQuestion,
} from './helpers/flows'
import { expect, prepareContext, test } from './helpers/fixtures'

/**
 * Flow 7: a question-by-question vote, from both sides.
 *
 * The organiser opens and closes the questions in turn; the voter's page follows by itself (it polls the
 * process every 10 seconds with jitter while the vote is live, every 30 outside it; every "auto" wait below gives it
 * 90). Covers the walk as the questions open: the summary while nothing is open, a question voted from it with exactly
 * one ballot in the `sign-batch` request, its result once it closes, an abstention, "Previous question", a question that
 * closes on screen and one that opens while the voter reads another, then the voter's codes once the vote ends, its
 * results and the receipt checked from another device.
 *
 * Needs the app server to run without QUESTION_BY_QUESTION=false (it is on by default).
 */

/** A screen follows the organiser's change with no reload: one poll, with its jitter, and some slack. */
const AUTO = { timeout: 90_000 }

const QUESTIONS = ['First question', 'Second question', 'Third question'].map((title) => ({
  title,
  choices: [{ label: 'Yes' }, { label: 'No' }] as [{ label: string }, { label: string }],
}))

test.describe('question-by-question voting', () => {
  // Signup, publish, three opens and closes, five waits on the voter's poll and a check from another device.
  test.setTimeout(25 * 60_000)

  test('the voter follows the organiser through every question of the vote', async ({ page, browser }) => {
    const seed = String(Date.now()).slice(-6)
    const members = makeMembers(3, seed)
    const [member] = members

    // --- 1. organiser ------------------------------------------------------
    await signUpWithOrganization(page, `QbQ Org ${seed}`)
    await importMembers(page, members)
    const processId = await createAndPublishTwoFactorProcess(page, {
      title: `E2E question by question ${seed}`,
      questions: QUESTIONS,
      startPaused: true,
      voterResults: true,
      // Credentials only: the journey does not wait on email.
      twoFactor: false,
    })
    expect(processId).toBeTruthy()

    const voterContext = await browser.newContext()
    await prepareContext(voterContext)
    const voter = await voterContext.newPage()
    const summary = voterScreen(voter, 'summary')
    const heading = () => walkQuestion(voter).getByRole('heading', { level: 1 })

    try {
      // --- 2. voter identifies first: nothing is open, so the summary -------
      await voter.goto(`/processes/${processId}`)
      await identifyWithMemberNumber(voter, member, 'summary')

      // --- 3. every sign-batch request of the voter ---------------------------
      const signBatches = trackSignBatches(voter)

      // --- 4. the first question opens: the summary offers it, and stays -------
      await openQuestion(page, processId, 0)
      await expect(summaryVote(voter, 0)).toBeVisible(AUTO)
      await summaryVote(voter, 0).click()
      await expect(walkQuestion(voter, true)).toBeVisible()
      await expect(heading()).toHaveText(QUESTIONS[0].title)

      // --- 5. cast it: one ballot, and nothing else is votable, so the summary -
      await castOpenQuestion(voter, 0)
      await expect(summary).toBeVisible()
      expect(signBatches).toEqual([1])

      // --- 6. it closes: its result stays on the summary ----------------------
      await closeQuestion(page, processId, 0)
      // The card shows once the tally is public: the organiser's count, polled by the voter.
      await expect(summaryResults(voter, 0)).toBeVisible({ timeout: 120_000 })

      // --- 7. the second opens: abstain, then come back to it ------------------
      await openQuestion(page, processId, 1)
      await expect(summaryVote(voter, 1)).toBeVisible(AUTO)
      await summaryVote(voter, 1).click()
      await expect(heading()).toHaveText(QUESTIONS[1].title)
      // Abstaining sends nothing and moves to the next question of the walk, not opened yet.
      await abstain(voter)
      await expect(walkQuestion(voter, false)).toBeVisible()
      await expect(heading()).toHaveText(QUESTIONS[2].title)
      await previousQuestion(voter).click()
      await expect(walkQuestion(voter, true)).toBeVisible()
      await expect(heading()).toHaveText(QUESTIONS[1].title)

      // --- 8. it closes unvoted while on screen: read-only in place -----------
      await closeQuestion(page, processId, 1)
      await expect(walkQuestion(voter, false)).toBeVisible(AUTO)
      await expect(heading()).toHaveText(QUESTIONS[1].title)
      // Abstaining cast nothing: no sign-batch request since step 5.
      expect(signBatches).toEqual([1])

      // --- 9. the third opens while the voter reads the second: the notice leads to it
      await openQuestion(page, processId, 2)
      const notice = walkQuestion(voter, false)
        .getByRole('status')
        .filter({ has: voter.getByRole('button') })
      await expect(notice).toBeVisible(AUTO)
      await notice.getByRole('button').click()
      await expect(walkQuestion(voter, true)).toBeVisible()
      await expect(heading()).toHaveText(QUESTIONS[2].title)
      await castOpenQuestion(voter, 1)
      await expect(summary).toBeVisible()
      expect(signBatches).toEqual([1, 1])

      // --- 10. the vote ends; the voter's page keeps the codes of what they cast
      // Closing the last question closes the vote too, so `endVote` has nothing left to click then.
      await closeQuestion(page, processId, 2)
      await endVote(page, processId)
      await expect(voterScreen(voter, 'alreadyVoted')).toBeVisible(AUTO)
      expect(await receiptCodes(voterScreen(voter, 'alreadyVoted'))).toHaveLength(2)
      await voterScreen(voter, 'alreadyVoted')
        .getByRole('button', { name: /^Show the results$/ })
        .click()
      await expect(voterScreen(voter, 'results')).toBeVisible()

      // --- 11. another device checks the receipt: questions 1 and 3 ------------
      const otherContext = await browser.newContext()
      await prepareContext(otherContext)
      try {
        const other = await otherContext.newPage()
        await other.goto(`/processes/${processId}`)
        await expect(voterScreen(other, 'closed')).toBeVisible({ timeout: 60_000 })
        const checkVote = other.getByTestId('voter-check-vote')
        await waitForHydration(checkVote, 30_000)
        await checkVote.click()
        await identifyWithMemberNumber(other, member, 'alreadyVoted')
        expect(await receiptCodes(voterScreen(other, 'alreadyVoted'))).toHaveLength(2)
      } finally {
        await otherContext.close()
      }

      // --- 12. an observer reads the per-question counts -----------------------
      const observerContext = await browser.newContext()
      await prepareContext(observerContext)
      try {
        const observer = await observerContext.newPage()
        await observer.goto(`/processes/${processId}`)
        await expect(voterScreen(observer, 'closed')).toBeVisible({ timeout: 60_000 })
        await observer.getByRole('button', { name: /^Show the results$/ }).click()
        const results = voterScreen(observer, 'results')
        await expect(results).toBeVisible()
        // Label, count and share run together ("Yes1 vote100%"), so no `\b` on either side of the count.
        const questionResult = (title: string) =>
          results.locator('section').filter({ has: observer.getByRole('heading', { level: 2, name: title }) })
        await expect(questionResult(QUESTIONS[0].title)).toContainText(/(?<!\d)1 vote(?![a-z])/, { timeout: 120_000 })
        await expect(questionResult(QUESTIONS[1].title)).not.toContainText(/(?<!\d)[1-9]\d* votes?(?![a-z])/)
        await expect(questionResult(QUESTIONS[2].title)).toContainText(/(?<!\d)1 vote(?![a-z])/, { timeout: 120_000 })
      } finally {
        await observerContext.close()
      }
    } finally {
      await voterContext.close()
    }
  })
})
