import { makeMembers } from './helpers/data'
import { restrictQuestions } from './helpers/eligibility'
import {
  createAndPublishTwoFactorProcess,
  identifyWithMemberNumber,
  importMembers,
  type QuestionSpec,
  receiptCodes,
  signUpWithOrganization,
  submitBallot,
  trackSignBatches,
  voterScreen,
} from './helpers/flows'
import { checkBallotOption, expect, prepareContext, test } from './helpers/fixtures'

/**
 * Per-question eligibility on a census that is not restricted as a whole. Three questions sit on one screen; member B
 * may answer the first and the third, member C none. B sees only those two and signs only their ballots; C lands on
 * the not-eligible screen and signs nothing.
 */

const QUESTIONS: QuestionSpec[] = [
  { title: 'First question', choices: [{ label: 'Agree first' }, { label: 'Disagree first' }] },
  { title: 'Second question', choices: [{ label: 'Agree second' }, { label: 'Disagree second' }] },
  { title: 'Third question', choices: [{ label: 'Agree third' }, { label: 'Disagree third' }] },
]

test.describe('per-question eligibility on the voter page', () => {
  // Signup, publish and two votes.
  test.setTimeout(15 * 60_000)

  // The contract is the backend and the app's question filter, which do not depend on the layout.
  test.beforeEach(async ({}, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium', 'runs in the chromium project only')
  })

  test('a member sees and signs only the questions they may answer; a member for none signs nothing', async ({
    page,
    browser,
  }) => {
    const seed = String(Date.now()).slice(-6)
    const [memberA, memberB, memberC] = makeMembers(3, seed)

    const organizer = await signUpWithOrganization(page, `Eligibility Org ${seed}`)
    await importMembers(page, [memberA, memberB, memberC])
    const processId = await createAndPublishTwoFactorProcess(page, {
      title: `E2E eligibility ${seed}`,
      questions: QUESTIONS,
      oneByOne: false,
      twoFactor: false,
    })
    expect(processId).toBeTruthy()

    await restrictQuestions(organizer, processId, [
      [memberA.memberNumber, memberB.memberNumber],
      [memberA.memberNumber],
      [memberA.memberNumber, memberB.memberNumber],
    ])

    // --- member B: eligible for the first and third question ------------------
    const voterB = await browser.newContext()
    await prepareContext(voterB)
    const pageB = await voterB.newPage()
    try {
      await pageB.goto(`/processes/${processId}`)
      const signBatchesB = trackSignBatches(pageB)
      await identifyWithMemberNumber(pageB, memberB, 'roomSet')

      const ballot = voterScreen(pageB, 'roomSet')
      await expect(ballot.getByRole('radiogroup')).toHaveCount(2)
      await expect(ballot.getByRole('radiogroup', { name: QUESTIONS[1].title })).toHaveCount(0)

      for (const index of [0, 2]) {
        const group = ballot.getByRole('radiogroup', { name: QUESTIONS[index].title })
        // The fields stay disabled until the SDK reports the voter able to vote, which can land after identification.
        await expect(group.locator('input[type="radio"]').first()).toBeEnabled({ timeout: 60_000 })
        await checkBallotOption(group.locator('input[type="radio"][value="0"]'))
      }

      await submitBallot(pageB)
      expect(signBatchesB).toEqual([2])
      expect(await receiptCodes(pageB.getByTestId('vote-receipt'))).toHaveLength(2)
    } finally {
      await voterB.close()
    }

    // --- member C: eligible for no question -----------------------------------
    const voterC = await browser.newContext()
    await prepareContext(voterC)
    const pageC = await voterC.newPage()
    try {
      await pageC.goto(`/processes/${processId}`)
      const signBatchesC = trackSignBatches(pageC)
      await identifyWithMemberNumber(pageC, memberC, 'notEligible')

      await expect(pageC.getByTestId('voter-cast')).toHaveCount(0)
      expect(signBatchesC).toEqual([])
    } finally {
      await voterC.close()
    }
  })
})
