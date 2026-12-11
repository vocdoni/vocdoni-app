import { makeMembers } from './helpers/data'
import {
  authenticateVoterWithOtp,
  chooseVoterLayout,
  createAndPublishTwoFactorProcess,
  importMembers,
  receiptCodes,
  signUpWithOrganization,
  submitBallot,
  trackSignBatches,
  voterScreen,
} from './helpers/flows'
import { checkBallotOption, expect, prepareContext, test } from './helpers/fixtures'

/**
 * The voter layouts no other spec covers (see e2e/README.md): the dialog for all four choices, and C with three
 * questions, cast once with the whole set signed in one `sign-batch` request.
 */

const QUESTIONS = ['First question', 'Second question', 'Third question'].map((title) => ({
  title,
  choices: [{ label: 'Yes' }, { label: 'No' }] as [{ label: string }, { label: string }],
}))

type Layout = { oneByOne: boolean; startPaused: boolean }

/** Every combination of the two choices, as the matrix names them. */
const COMBINATIONS: Array<{ id: string } & Layout> = [
  { id: 'A', oneByOne: true, startPaused: false },
  { id: 'C', oneByOne: false, startPaused: false },
  { id: 'D', oneByOne: true, startPaused: true },
  { id: 'F', oneByOne: false, startPaused: true },
]

test.describe('voter layout matrix', () => {
  test.setTimeout(30 * 60_000)

  test('the dialog asks two questions, never which questions voters see, and keeps every choice', async ({ page }) => {
    const seed = String(Date.now()).slice(-6)
    await signUpWithOrganization(page, `Matrix Org ${seed}`)
    await page.goto('/admin/processes/create')
    await expect(page.locator('input[name="title"]')).toBeVisible()

    for (const { id, ...layout } of COMBINATIONS) {
      await chooseVoterLayout(page, layout)

      // Reopened, the dialog holds what was saved, and has no choice of which questions voters see.
      await page.getByTestId('voter-layout-edit').click()
      const dialog = page.getByRole('dialog')
      const checked = (value: string) => dialog.locator(`input[value="${value}"]`)
      await expect(checked(layout.oneByOne ? 'oneByOne' : 'together'), id).toBeChecked()
      await expect(checked(layout.startPaused ? 'paused' : 'start'), id).toBeChecked()
      await expect(dialog.locator('input[value="open"], input[value="all"]'), id).toHaveCount(0)
      await page.keyboard.press('Escape')
      await expect(dialog).toBeHidden()
    }
  })

  test('C with three questions: one screen with all of them, one cast that signs the set', async ({
    page,
    browser,
  }) => {
    const seed = String(Date.now()).slice(-6)
    const members = makeMembers(2, seed)
    await signUpWithOrganization(page, `C Org ${seed}`)
    await importMembers(page, members)
    const processId = await createAndPublishTwoFactorProcess(page, {
      title: `E2E layout C ${seed}`,
      questions: QUESTIONS,
      oneByOne: false,
    })
    expect(processId).toBeTruthy()

    const context = await browser.newContext()
    await prepareContext(context)
    const voter = await context.newPage()
    try {
      await voter.goto(`/processes/${processId}`)
      const signBatches = trackSignBatches(voter)
      await authenticateVoterWithOtp(voter, members[0], 'roomSet')
      const ballot = voterScreen(voter, 'roomSet')
      for (const question of QUESTIONS) {
        const group = ballot.getByRole('radiogroup', { name: question.title })
        await expect(group.locator('input[type="radio"]').first()).toBeEnabled({ timeout: 60_000 })
        await checkBallotOption(group.locator('input[type="radio"][value="0"]'))
      }
      await submitBallot(voter)
      // The set names its three questions in `only`: one request, three ballots.
      expect(signBatches).toEqual([QUESTIONS.length])
      expect(await receiptCodes(voter.getByTestId('vote-receipt'))).toHaveLength(QUESTIONS.length)
    } finally {
      await context.close()
    }
  })
})
