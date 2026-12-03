import { makeMembers } from './helpers/data'
import {
  createAndPublishTwoFactorProcess,
  identifyWithMemberNumber,
  importMembers,
  openQuestion,
  type ProcessSpec,
  signUpWithOrganization,
  voterScreen,
} from './helpers/flows'
import { checkBallotOption, expect, prepareContext, test } from './helpers/fixtures'
import type { Page } from '@playwright/test'

/**
 * The voter layouts of a vote that starts paused, besides the question-by-question journey (row 3, its own spec):
 * row 4 browses every question one per screen, row 5 opens two questions together on one screen, row 6 shows every
 * question on one screen with the closed ones disabled. Auth-only `memberNumber` census, organiser and voter in two
 * contexts. Each wait on the voter's poll is up to 90 seconds.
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
  layout: Pick<ProcessSpec, 'oneByOne' | 'showAllQuestions'>,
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

/** The ballot sizes of the voter's `sign-batch` requests, so a test can tell what a cast sent. */
const trackSignBatches = (voter: Page): number[] => {
  const sizes: number[] = []
  voter.on('request', (request) => {
    if (!request.url().includes('/sign-batch')) return
    sizes.push((request.postDataJSON() as { ballots?: unknown[] } | null)?.ballots?.length ?? -1)
  })
  return sizes
}

/** "Previous question" and "Next question" sit beside the screen, not in it. */
const browse = (voter: Page, name: string) => voter.getByRole('button', { name, exact: true }).click()

test.describe('voter layouts of a paused vote', () => {
  test.setTimeout(20 * 60_000)

  test('row 4: question by question, every question browsable read-only', async ({ page, browser }) => {
    const { voter, context } = await setUp(page, browser, { oneByOne: true }, 'roomNotStarted')
    try {
      const heading = (kind: string) => voterScreen(voter, kind).getByRole('heading', { level: 1 })

      // Nothing is open, yet the voter reads every question with "Next question" and "Previous question".
      await browse(voter, 'Next question')
      await expect(voterScreen(voter, 'roomRead')).toBeVisible()
      await expect(heading('roomRead')).toHaveText(QUESTIONS[0].title)
      await expect(voterScreen(voter, 'roomRead').locator('input[type="radio"]').first()).toBeDisabled()

      await browse(voter, 'Next question')
      await expect(heading('roomRead')).toHaveText(QUESTIONS[1].title)

      await browse(voter, 'Previous question')
      await expect(heading('roomRead')).toHaveText(QUESTIONS[0].title)
    } finally {
      await context.close()
    }
  })

  test('row 5: together, only the open questions, on one screen', async ({ page, browser }) => {
    const { processId, voter, context } = await setUp(
      page,
      browser,
      { oneByOne: false, showAllQuestions: false },
      'roomNotStarted'
    )
    try {
      const signBatches = trackSignBatches(voter)
      await openQuestion(page, processId, 0)
      await openQuestion(page, processId, 1)

      const set = voterScreen(voter, 'roomSet')
      await expect(set).toBeVisible(AUTO)
      // The two open questions only: the third is not listed.
      await expect(set.getByRole('radiogroup')).toHaveCount(2)
      for (const question of QUESTIONS.slice(0, 2)) {
        const group = set.getByRole('radiogroup', { name: question.title })
        await expect(group.locator('input[type="radio"]').first()).toBeEnabled({ timeout: 60_000 })
        await checkBallotOption(group.locator('input[type="radio"][value="0"]'))
      }
      await voter.getByTestId('voter-cast').click()
      await expect.poll(() => signBatches, { timeout: 180_000 }).toEqual([2])
    } finally {
      await context.close()
    }
  })

  test('row 6: together, every question on one screen, the closed ones disabled', async ({ page, browser }) => {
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
    } finally {
      await context.close()
    }
  })
})
