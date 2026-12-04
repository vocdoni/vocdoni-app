import { makeMembers } from './helpers/data'
import {
  authenticateVoterWithOtp,
  createAndPublishTwoFactorProcess,
  importMembers,
  type QuestionSpec,
  receiptCodes,
  signUpWithOrganization,
  submitBallot,
  voterScreen,
} from './helpers/flows'
import { checkBallotOption, expect, prepareContext, test } from './helpers/fixtures'

/**
 * The single-screen voter journey (combination C): a vote whose questions are all on one screen and open at the start.
 * Email 2FA census of two single-choice questions: the welcome, both questions on one screen (`roomSet`), one cast and
 * the voted view, with one code per question.
 */

const QUESTIONS: QuestionSpec[] = [
  { title: 'First question', choices: [{ label: 'Agree first' }, { label: 'Disagree first' }] },
  { title: 'Second question', choices: [{ label: 'Agree second' }, { label: 'Disagree second' }] },
]

test.describe('the single-screen voter journey', () => {
  // Signup, publish and one vote.
  test.setTimeout(15 * 60_000)

  test('a member answers every question on one screen and casts them once', async ({ page, browser }) => {
    const seed = String(Date.now()).slice(-6)
    const members = makeMembers(2, seed)

    await signUpWithOrganization(page, `One Screen Org ${seed}`)
    await importMembers(page, members)
    const processId = await createAndPublishTwoFactorProcess(page, {
      title: `E2E one screen ${seed}`,
      questions: QUESTIONS,
      oneByOne: false,
    })
    expect(processId).toBeTruthy()

    const voterContext = await browser.newContext()
    await prepareContext(voterContext)
    const voter = await voterContext.newPage()
    try {
      await voter.goto(`/processes/${processId}`)
      await authenticateVoterWithOtp(voter, members[0])
      await voterScreen(voter, 'welcome').locator('[data-scope="action-bar"] button').first().click()

      const ballot = voterScreen(voter, 'roomSet')
      await expect(ballot).toBeVisible({ timeout: 30_000 })
      for (const question of QUESTIONS) {
        const group = ballot.getByRole('radiogroup', { name: question.title })
        // The fields stay disabled until the SDK reports the voter able to vote, which can land after identification.
        await expect(group.locator('input[type="radio"]').first()).toBeEnabled({ timeout: 60_000 })
        await checkBallotOption(group.locator('input[type="radio"][value="0"]'))
      }

      await submitBallot(voter)
      expect(await receiptCodes(voter.getByTestId('vote-receipt'))).toHaveLength(2)
    } finally {
      await voterContext.close()
    }
  })
})
