import { makeMembers } from './helpers/data'
import {
  abstain,
  authenticateVoterWithOtp,
  createAndPublishTwoFactorProcess,
  endVote,
  importMembers,
  pauseVote,
  previousQuestion,
  receiptCodes,
  resumeVote,
  signUpWithOrganization,
  summaryResults,
  summaryVote,
  trackSignBatches,
  voteQuestion,
  votedCodes,
  voterScreen,
  walkQuestion,
} from './helpers/flows'
import { expect, prepareContext, test } from './helpers/fixtures'

/**
 * Flow 8: the walk, one question per screen, end to end, with the screens the other specs skip.
 *
 * Email 2FA census of two single-choice questions, both open from the start. The voter votes question 1, abstains on
 * question 2, reaches the summary, votes question 2 from it and sees both receipts; each cast signs exactly one ballot
 * (`sign-batch`). After a reload a second identification lands on the summary with the same codes and each question's
 * provisional result. A second member identifies while the vote is paused and lands on the summary with the paused
 * notice; on resume the summary offers the vote without moving them. The end brings the closed screen and the final
 * results. The voter's page polls the process every 30 seconds with jitter, so every "auto" wait gives it 90.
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

test.describe('the walk voter journey', () => {
  // Signup, publish, two casts, a second identification, a pause and the end with its count.
  test.setTimeout(25 * 60_000)

  test('a member votes one question, abstains on the other, votes it from the summary and follows pause and end', async ({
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
      // One question per screen, the walk this journey covers (the form's default is every question on one).
      oneByOne: true,
    })
    expect(processId).toBeTruthy()

    const voterContext = await browser.newContext()
    await prepareContext(voterContext)
    const voter = await voterContext.newPage()
    const secondContext = await browser.newContext()
    await prepareContext(secondContext)
    const secondVoter = await secondContext.newPage()
    const heading = () => walkQuestion(voter).getByRole('heading', { level: 1 })

    try {
      // --- 2. vote question 1, abstain on question 2 ------------------------
      await voter.goto(`/processes/${processId}`)
      const signBatches = trackSignBatches(voter)
      await authenticateVoterWithOtp(voter, first)
      await expect(heading()).toHaveText(QUESTIONS[0].title)
      // The first question of the walk has no "Previous question".
      await expect(previousQuestion(voter)).toBeHidden()
      await voteQuestion(voter, { question: 0, type: 'single', choices: [0] })
      // The cast signed question 1 alone, and the walk moved on to question 2, still votable.
      await expect.poll(() => signBatches, { timeout: 60_000 }).toEqual([1])
      await expect(walkQuestion(voter, true)).toBeVisible()
      await expect(heading()).toHaveText(QUESTIONS[1].title)

      // "Abstain on this question" sends nothing; after the last question the walk reaches the summary.
      await abstain(voter)
      const summary = voterScreen(voter, 'summary')
      await expect(summary).toBeVisible()
      expect(signBatches).toEqual([1])
      expect(await receiptCodes(summary)).toHaveLength(1)

      // --- 3. vote question 2 from the summary -------------------------------
      await summaryVote(voter, 1).click()
      await expect(walkQuestion(voter, true)).toBeVisible()
      await expect(heading()).toHaveText(QUESTIONS[1].title)
      await voteQuestion(voter, { question: 1, type: 'single', choices: [1] })
      // Nothing is left to vote: the cast lands on the summary, with both receipts.
      await expect(summary).toBeVisible()
      await expect.poll(() => signBatches, { timeout: 60_000 }).toEqual([1, 1])
      const castCodes = await votedCodes(voter, 2)
      expect(castCodes).toHaveLength(2)
      await expect(summaryVote(voter, 0)).toBeHidden()
      await expect(summaryVote(voter, 1)).toBeHidden()

      // --- 4. identify again: the summary, the same codes, the provisional results
      // A voter's CSP session does not survive a reload.
      await voter.reload()
      await authenticateVoterWithOtp(voter, first, 'summary')
      expect(await votedCodes(voter, 2)).toEqual(castCodes)
      // Each question the voter voted shows its result once the tally is public.
      await expect(summaryResults(voter)).toHaveCount(2, { timeout: 120_000 })

      // --- 5. paused: a second member lands on the summary, and is offered the vote on resume
      await pauseVote(page, processId)
      await secondVoter.goto(`/processes/${processId}`)
      // The page's HTML is cached for a minute, so it may still read the vote open: the member identifies once the
      // page shows the pause, as the landing is decided from what the page knows then.
      await expect(secondVoter.locator('[data-vote-status="paused"] >> visible=true').first()).toBeVisible({
        timeout: 120_000,
      })
      await authenticateVoterWithOtp(secondVoter, second, 'summary')
      const secondSummary = voterScreen(secondVoter, 'summary')
      // The paused notice: the summary's one status region for a voter with no code.
      await expect(secondSummary.getByRole('status')).toBeVisible()
      await expect(summaryVote(secondVoter, 0)).toBeHidden()
      await resumeVote(page, processId)
      await expect(summaryVote(secondVoter, 0)).toBeVisible(AUTO)
      await expect(secondSummary).toBeVisible()

      // --- 6. the end: closed, then the final results -------------------------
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
    } finally {
      await secondContext.close()
      await voterContext.close()
    }
  })
})
