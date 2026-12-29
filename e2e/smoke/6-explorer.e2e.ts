import { expect, test } from '../helpers/fixtures'
import { requireState } from './state'

// docs/qa/explorer.md. EXPLORER_URL is the Explorer of the environment under test.

const explorer = (process.env.EXPLORER_URL ?? '').replace(/\/$/, '')

test.describe('explorer', () => {
  test('E1 the chain is producing blocks', async ({ page }) => {
    await page.goto(explorer)
    await expect(page.getByText('Producing blocks', { exact: true })).toBeVisible({ timeout: 60_000 })
  })

  test('E2 verify a vote from its receipt', async ({ page }) => {
    const { voteId } = requireState('voteId')

    await page.goto(`${explorer}/verify/${voteId}`)
    await expect(page.getByText('Your vote was counted', { exact: true })).toBeVisible({ timeout: 60_000 })
    await page.getByRole('button', { name: /^Part of / }).click({ timeout: 60_000 })
    await page.locator('a[href^="/process/"]').first().click()
    await expect(page.getByText('Voting open', { exact: true }).first()).toBeVisible({ timeout: 60_000 })
  })
})
