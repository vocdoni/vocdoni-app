import { makeMembers } from './helpers/data'
import {
  castOpenQuestion,
  createAndPublishTwoFactorProcess,
  identifyWithMemberNumber,
  importMembers,
  openAllQuestions,
  openQuestion,
  previousQuestion,
  type ProcessSpec,
  signUpWithOrganization,
  summaryTitle,
  summaryVote,
  trackSignBatches,
  votedCodes,
  voterScreen,
  walkQuestion,
} from './helpers/flows'
import { checkBallotOption, expect, prepareContext, test } from './helpers/fixtures'
import type { Page } from '@playwright/test'

/**
 * The paused voter layouts D and F (see e2e/README.md), each to the receipts with one code per question, on an
 * auth-only `memberNumber` census. Questions open one by one or with one "Open all" click. Each wait on the voter's
 * poll is up to 90 seconds.
 */

const AUTO = { timeout: 90_000 }

const QUESTIONS = ['First question', 'Second question', 'Third question'].map((title) => ({
  title,
  choices: [{ label: 'Yes' }, { label: 'No' }] as [{ label: string }, { label: string }],
}))

/** Signs up, publishes a paused vote built from `layout` and returns the voter's page, identified on `landing`. */
const setUp = async (
  page: Page,
  browser: Parameters<Parameters<typeof test>[2]>[0]['browser'],
  layout: Pick<ProcessSpec, 'oneByOne'>,
  landing: string
) => {
  const seed = String(Date.now()).slice(-6)
  const members = makeMembers(2, seed)
  await signUpWithOrganization(page, `Layout Org ${seed}`)
  await importMembers(page, members)
  const processId = await createAndPublishTwoFactorProcess(page, {
    title: `E2E layout ${seed}`,
    questions: QUESTIONS,
    startPaused: true,
    // Credentials only: the journey does not wait on email.
    twoFactor: false,
    ...layout,
  })
  expect(processId).toBeTruthy()

  const context = await browser.newContext()
  await prepareContext(context)
  const voter = await context.newPage()
  await voter.goto(`/processes/${processId}`)
  await identifyWithMemberNumber(voter, members[0], landing)
  return { processId, voter, context }
}

/**
 * One per screen, from the summary: opens each question in turn, which leaves the voter on the summary, and votes it
 * from there. Each cast leaves nothing else votable, so it lands on the summary again.
 */
const castEachInTurn = async (page: Page, voter: Page, processId: string, from = 0) => {
  for (let index = from; index < QUESTIONS.length; index++) {
    await openQuestion(page, processId, index)
    await expect(summaryVote(voter, index)).toBeVisible(AUTO)
    await summaryVote(voter, index).click()
    await castOpenQuestion(voter, 0)
    await expect(voterScreen(voter, 'summary')).toBeVisible()
  }
}

test.describe('voter layouts of a paused vote', () => {
  test.setTimeout(20 * 60_000)

  test('D: one per screen, from the summary, each question voted as it opens', async ({ page, browser }) => {
    const { processId, voter, context } = await setUp(page, browser, { oneByOne: true }, 'summary')
    try {
      const signBatches = trackSignBatches(voter)
      // Nothing is open: the summary lists every question, and none offers a vote.
      await expect(voterScreen(voter, 'summary').getByRole('heading', { level: 2 })).toHaveCount(QUESTIONS.length)
      await expect(summaryVote(voter, 0)).toBeHidden()
      await castEachInTurn(page, voter, processId)
      // Each cast signed its question alone.
      expect(signBatches).toEqual([1, 1, 1])
      expect(await votedCodes(voter, QUESTIONS.length)).toHaveLength(QUESTIONS.length)
    } finally {
      await context.close()
    }
  })

  test('D: questions not open read with "Next"; one that opens is announced; "Open all" opens the rest', async ({
    page,
    browser,
  }) => {
    const { processId, voter, context } = await setUp(page, browser, { oneByOne: true }, 'summary')
    try {
      const signBatches = trackSignBatches(voter)
      const heading = () => walkQuestion(voter).getByRole('heading', { level: 1 })

      // From the summary, a question's title goes to it: the last one, read-only.
      await summaryTitle(voter, 2).click()
      await expect(walkQuestion(voter, false)).toBeVisible()
      await expect(heading()).toHaveText(QUESTIONS[2].title)
      await expect(walkQuestion(voter).locator('input[type="radio"]').first()).toBeDisabled()
      await previousQuestion(voter).click()
      await expect(heading()).toHaveText(QUESTIONS[1].title)
      await previousQuestion(voter).click()
      await expect(heading()).toHaveText(QUESTIONS[0].title)
      // "Next", the main action of a read-only question.
      await walkQuestion(voter, false).locator('[data-scope="action-bar"] [data-part="primary"] button').click()
      await expect(heading()).toHaveText(QUESTIONS[1].title)

      // A question that opens leaves the voter where they read; the notice takes them to its ballot.
      await openQuestion(page, processId, 0)
      const read = walkQuestion(voter, false)
      const notice = read.getByRole('status').filter({ has: voter.getByRole('button') })
      await expect(notice).toBeVisible(AUTO)
      await expect(heading()).toHaveText(QUESTIONS[1].title)
      await notice.getByRole('button').click()
      await expect(walkQuestion(voter, true)).toBeVisible()
      await expect(heading()).toHaveText(QUESTIONS[0].title)
      await castOpenQuestion(voter, 0)
      // Nothing else is votable: the cast lands on the summary.
      await expect(voterScreen(voter, 'summary')).toBeVisible()
      // "Open all" opens the two waiting questions together; each is still cast on its own.
      await openAllQuestions(page, processId, [1, 2])
      await expect(summaryVote(voter, 1)).toBeVisible(AUTO)
      await expect(summaryVote(voter, 2)).toBeVisible(AUTO)
      await summaryVote(voter, 1).click()
      await castOpenQuestion(voter, 0)
      // The cast moves on to the next question that is open and not voted yet.
      await expect(walkQuestion(voter, true)).toBeVisible()
      await expect(heading()).toHaveText(QUESTIONS[2].title)
      await castOpenQuestion(voter, 0)
      await expect(voterScreen(voter, 'summary')).toBeVisible()
      expect(signBatches).toEqual([1, 1, 1])
      expect(await votedCodes(voter, QUESTIONS.length)).toHaveLength(QUESTIONS.length)
    } finally {
      await context.close()
    }
  })

  test('F: one screen, every question, the ones not open disabled, "Open all" to the voted view', async ({
    page,
    browser,
  }) => {
    const { processId, voter, context } = await setUp(page, browser, { oneByOne: false }, 'roomAll')
    try {
      const signBatches = trackSignBatches(voter)
      const all = voterScreen(voter, 'roomAll')
      const radios = (title: string) => all.getByRole('group', { name: title }).locator('input[type="radio"]').first()

      // Nothing is open: every question is listed and disabled.
      for (const question of QUESTIONS) await expect(radios(question.title)).toBeDisabled()

      await openQuestion(page, processId, 0)
      const first = all.getByRole('radiogroup', { name: QUESTIONS[0].title })
      await expect(first.locator('input[type="radio"]').first()).toBeEnabled(AUTO)
      // The others stay read-only on the same screen.
      await expect(radios(QUESTIONS[1].title)).toBeDisabled()
      await expect(radios(QUESTIONS[2].title)).toBeDisabled()

      await checkBallotOption(first.locator('input[type="radio"][value="0"]'))
      await voter.getByTestId('voter-cast').click()
      // One cast sends only the open question; the screen stays the same one.
      await expect.poll(() => signBatches, { timeout: 180_000 }).toEqual([1])
      await expect(all).toBeVisible()
      await expect(radios(QUESTIONS[1].title)).toBeDisabled()

      await openAllQuestions(page, processId, [1, 2])
      for (const question of QUESTIONS.slice(1)) {
        const group = all.getByRole('radiogroup', { name: question.title })
        await expect(group.locator('input[type="radio"]').first()).toBeEnabled(AUTO)
        await checkBallotOption(group.locator('input[type="radio"][value="0"]'))
      }
      await voter.getByTestId('voter-cast').click()
      await expect.poll(() => signBatches, { timeout: 180_000 }).toEqual([1, 2])
      await expect(voterScreen(voter, 'voted')).toBeVisible(AUTO)
      expect(await votedCodes(voter, QUESTIONS.length)).toHaveLength(QUESTIONS.length)
    } finally {
      await context.close()
    }
  })
})
