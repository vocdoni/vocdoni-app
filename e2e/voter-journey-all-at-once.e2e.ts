import { makeMembers, uniqueEmail } from './helpers/data'
import {
  abstain,
  authenticateVoterWithOtp,
  createAndPublishTwoFactorProcess,
  endVote,
  importMembers,
  openIdentifyModal,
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
  waitForHydration,
  walkQuestion,
} from './helpers/flows'
import { checkCheckbox, expect, prepareContext, test } from './helpers/fixtures'
import { inboxFor, MailSubjects, subjectMatches } from './helpers/mailhog'

/**
 * Flow 8: the walk, one question per screen, end to end, with the screens the other specs skip.
 *
 * Email 2FA census of two single-choice questions, both open from the start. An outsider is refused and gets no code.
 * The voter votes question 1, abstains on question 2, reaches the summary, votes question 2 from it and sees both
 * receipts; each cast signs exactly one ballot (`sign-batch`). After a reload a second identification lands on the
 * summary with the same codes and each question's provisional result. A second member identifies while the vote is
 * paused and lands on the summary with the paused notice; on resume the summary offers the vote without moving them.
 * The end brings the closed screen and the final results, and another device checks the vote after it. The voter's
 * page polls the process every 30 seconds with jitter, so every "auto" wait gives it 90.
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
  // Signup, publish, an outsider refusal, two casts, a second identification, a pause, the end and the check after it.
  test.setTimeout(25 * 60_000)

  test('an outsider gets no code, a member votes one question, abstains on the other, votes it from the summary, follows pause and end and checks the vote after it', async ({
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
    const heading = () => walkQuestion(voter).getByRole('heading', { level: 1 })

    try {
      // --- 2. vote question 1, abstain on question 2 ------------------------
      await voter.goto(`/processes/${processId}`)
      const signBatches = trackSignBatches(voter)
      await authenticateVoterWithOtp(voter, first)
      // The member's code mail went into the same queue later, so a mail to the outsider would have arrived by now.
      const strangerInbox = await inboxFor(stranger.email)
      const codeMails = strangerInbox.filter((mail) => subjectMatches(mail.subject, MailSubjects.twoFactorChallenge))
      expect(codeMails).toHaveLength(0)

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

      // --- 6. the end: the voter keeps their codes, then the final results -------------------------
      await endVote(page, processId)
      await expect(voterScreen(voter, 'alreadyVoted')).toBeVisible(AUTO)
      expect(await receiptCodes(voterScreen(voter, 'alreadyVoted'))).toEqual(castCodes)
      await voterScreen(voter, 'alreadyVoted')
        .getByRole('button', { name: /^Show the results$/ })
        .click()
      await expect(voterScreen(voter, 'results')).toBeVisible()
      // The chain marks every tally final a little after the end; until then the heading says it is counting.
      await expect(voterScreen(voter, 'results').getByRole('heading', { level: 1, name: 'Final results' })).toBeVisible(
        {
          timeout: 180_000,
        }
      )

      // --- 7. another device checks the vote after the end: same receipt codes ---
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
