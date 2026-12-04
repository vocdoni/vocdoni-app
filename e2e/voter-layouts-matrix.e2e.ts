import { makeMembers } from './helpers/data'
import {
  authenticateVoterWithOtp,
  chooseVoterLayout,
  createAndPublishTwoFactorProcess,
  fillBallot,
  importMembers,
  receiptCodes,
  signUpWithOrganization,
  submitBallot,
  voterScreen,
} from './helpers/flows'
import { checkBallotOption, expect, prepareContext, test } from './helpers/fixtures'
import type { Page } from '@playwright/test'

/**
 * The rest of the voter layout matrix (see the PR's "Behaviour matrix"): what the dialog asks for each of the eight
 * choices, B (one per screen, every question shown, which behaves as A until the SDK casts a subset) and C with every
 * question shown. A, C with only the open questions and D to G have their own specs. A question closing while the
 * vote is not paused (A as D, B as E, C as F or G) has no organiser control to drive it from the UI, so no e2e covers it.
 * Organiser and voter in two contexts.
 */

const QUESTIONS = ['First question', 'Second question', 'Third question'].map((title) => ({
  title,
  choices: [{ label: 'Yes' }, { label: 'No' }] as [{ label: string }, { label: string }],
}))

type Layout = { oneByOne: boolean; startPaused: boolean; showAllQuestions: boolean }

/** Every combination of the three choices, as the matrix numbers them. */
const COMBINATIONS: Array<{ id: string } & Layout> = [
  { id: 'A', oneByOne: true, startPaused: false, showAllQuestions: false },
  { id: 'B', oneByOne: true, startPaused: false, showAllQuestions: true },
  { id: 'C', oneByOne: false, startPaused: false, showAllQuestions: false },
  { id: 'C+', oneByOne: false, startPaused: false, showAllQuestions: true },
  { id: 'D', oneByOne: true, startPaused: true, showAllQuestions: false },
  { id: 'E', oneByOne: true, startPaused: true, showAllQuestions: true },
  { id: 'F', oneByOne: false, startPaused: true, showAllQuestions: false },
  { id: 'G', oneByOne: false, startPaused: true, showAllQuestions: true },
]

/** The welcome screen's primary action: on to the questions. */
const continueFromWelcome = (voter: Page) =>
  voterScreen(voter, 'welcome').locator('[data-scope="action-bar"] [data-part="primary"] button').click()

test.describe('voter layout matrix', () => {
  test.setTimeout(45 * 60_000)

  test('the dialog asks the third question only when it changes the vote, and keeps every choice', async ({ page }) => {
    const seed = String(Date.now()).slice(-6)
    await signUpWithOrganization(page, `Matrix Org ${seed}`)
    await page.goto('/admin/processes/create')
    await expect(page.locator('input[name="title"]')).toBeVisible()

    for (const { id, ...layout } of COMBINATIONS) {
      await chooseVoterLayout(page, layout)

      // Reopened, the dialog holds what was saved; the third question exists for every combination but A and B.
      await page.getByTestId('voter-layout-edit').click()
      const dialog = page.getByRole('dialog')
      const checked = (value: string) => dialog.locator(`input[value="${value}"]`)
      await expect(checked(layout.oneByOne ? 'oneByOne' : 'together'), id).toBeChecked()
      await expect(checked(layout.startPaused ? 'paused' : 'start'), id).toBeChecked()
      const asked = layout.startPaused || !layout.oneByOne
      // Not asked, the question keeps its room in the dialog but is invisible.
      await expect(
        dialog
          .locator('[data-part="item"]:visible')
          .filter({ has: page.locator('input[value="open"], input[value="all"]') }),
        id
      ).toHaveCount(asked ? 2 : 0)
      if (asked) await expect(checked(layout.showAllQuestions ? 'all' : 'open'), id).toBeChecked()
      await page.keyboard.press('Escape')
      await expect(dialog).toBeHidden()
    }
  })

  test('B: one per screen with every question shown steps through and casts like A', async ({ page, browser }) => {
    const seed = String(Date.now()).slice(-6)
    const members = makeMembers(2, seed)
    await signUpWithOrganization(page, `B Org ${seed}`)
    await importMembers(page, members)
    const processId = await createAndPublishTwoFactorProcess(page, {
      title: `E2E layout B ${seed}`,
      questions: QUESTIONS,
      oneByOne: true,
      showAllQuestions: true,
    })
    expect(processId).toBeTruthy()

    const context = await browser.newContext()
    await prepareContext(context)
    const voter = await context.newPage()
    try {
      await voter.goto(`/processes/${processId}`)
      await authenticateVoterWithOtp(voter, members[0])
      await fillBallot(
        voter,
        QUESTIONS.map((_, question) => ({ question, type: 'single' as const, choices: [0] }))
      )
      await submitBallot(voter)
      expect(await receiptCodes(voter.getByTestId('vote-receipt'))).toHaveLength(1)
    } finally {
      await context.close()
    }
  })

  test('C with every question shown: one screen with all of them, one cast', async ({ page, browser }) => {
    const seed = String(Date.now()).slice(-6)
    const members = makeMembers(2, seed)
    await signUpWithOrganization(page, `C Org ${seed}`)
    await importMembers(page, members)
    const processId = await createAndPublishTwoFactorProcess(page, {
      title: `E2E layout C ${seed}`,
      questions: QUESTIONS,
      oneByOne: false,
      showAllQuestions: true,
    })
    expect(processId).toBeTruthy()

    const context = await browser.newContext()
    await prepareContext(context)
    const voter = await context.newPage()
    try {
      await voter.goto(`/processes/${processId}`)
      await authenticateVoterWithOtp(voter, members[0])
      await continueFromWelcome(voter)
      const ballot = voterScreen(voter, 'roomSet')
      await expect(ballot).toBeVisible({ timeout: 30_000 })
      for (const question of QUESTIONS) {
        const group = ballot.getByRole('radiogroup', { name: question.title })
        await expect(group.locator('input[type="radio"]').first()).toBeEnabled({ timeout: 60_000 })
        await checkBallotOption(group.locator('input[type="radio"][value="0"]'))
      }
      await submitBallot(voter)
      expect(await receiptCodes(voter.getByTestId('vote-receipt'))).toHaveLength(QUESTIONS.length)
    } finally {
      await context.close()
    }
  })
})
