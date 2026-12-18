import type { Locator, Page } from '@playwright/test'
import { expect } from '../helpers/fixtures'

/**
 * From the census's view in Memberbase, "Create a vote with this census": a draft over that census with a title and
 * one single-choice question. Stops on the wizard, before its voter authentication.
 */
export const createDraftFromCensus = async (page: Page, censusName: string, title: string): Promise<void> => {
  await page.goto('/admin/memberbase/members')
  await page
    .getByRole('complementary', { name: 'Censuses and filters' })
    .getByRole('link', { name: censusName })
    .click()
  await page.getByRole('button', { name: 'Create a vote with this census' }).click()
  await page.waitForURL(/\/admin\/processes\/create\//)

  // The draft is created first and the page reloaded before the rest is typed: see fillProcessWizard in flows.ts.
  const titleInput = page.locator('input[name="title"]')
  await titleInput.fill(title)
  await titleInput.blur()
  await expect
    .poll(() => page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('draft-ids') ?? '{}')).length), {
      timeout: 60_000,
    })
    .toBeGreaterThan(0)
  await page.reload()
  await expect(titleInput).toHaveValue(title)

  await page.fill('input[name="questions.0.title"]', 'Do you agree?')
  await page.fill('input[name="questions.0.options.0.option"]', 'Yes')
  await page.fill('input[name="questions.0.options.1.option"]', 'No')
  await page.locator('input[name="questions.0.options.1.option"]').blur()
}

/** "Configure Voter Authentication" in the wizard's settings (a docked sidebar on desktop): its dialog. */
export const openVoterAuthentication = async (page: Page): Promise<Locator> => {
  await page.getByRole('button', { name: 'Configure Voter Authentication', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  return dialog
}
