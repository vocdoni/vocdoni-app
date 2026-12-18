import { checkCheckbox, expect, test } from '../helpers/fixtures'
import { adminSession, expectText, requireState, runPrefix } from './state'
import { createDraftFromCensus, openVoterAuthentication } from './wizard'

// docs/qa/payg.md. P3 stops once Stripe's Payment Element renders: the smoke run never pays.

test.use({ storageState: adminSession })

test.describe('payg', () => {
  test('P2 price of a paid draft', { tag: '@mutating' }, async ({ page }) => {
    const { census } = requireState('session', 'census')

    await createDraftFromCensus(page, census.name, `${runPrefix} paid draft`)
    const dialog = await openVoterAuthentication(page)
    await checkCheckbox(
      dialog
        .locator('[data-scope="checkbox"][data-part="root"]')
        .filter({ has: page.locator('input[value="memberNumber"]') })
    )
    await dialog
      .locator('[data-scope="radio-group"][data-part="item"]')
      .filter({ has: page.locator('input[value="sms"]') })
      .click()
    await expect(dialog.locator('input[value="sms"]')).toBeChecked()
    await dialog.getByRole('button', { name: 'Save', exact: true }).click()
    await expectText(page, 'Sign-in settings saved', 60_000)
    await expect(dialog).toBeHidden()

    // "Saved": the sign-in settings dialog does not save the draft and leaves the wizard's Save disabled, so the draft
    // is saved the way the wizard does on its own, on leaving a field.
    const save = page.locator('#process-create').getByRole('button', { name: 'Save', exact: true })
    if (await save.isEnabled()) {
      await save.click()
    } else {
      await page.locator('input[name="title"]').focus()
      await page.locator('input[name="title"]').blur()
    }

    // The wizard's price, in its settings sidebar. Whole euros print without decimals (€1), so both forms pass.
    const price = page.locator('aside').filter({ has: page.getByRole('heading', { name: 'Price' }) })
    await expect(price.getByText('SMS verification code', { exact: true })).toBeVisible({ timeout: 60_000 })
    await expect(price.getByText('Minimum charge', { exact: true })).toBeVisible()
    await expect(price.getByText('Total', { exact: true })).toBeVisible()
    await expect(price.getByText(/^€1(\.00)?$/).last()).toBeVisible()
    await expect(price.getByText('Prices exclude VAT, which is added when you top up your wallet.')).toBeVisible()
    await expect(price.getByText(/Your wallet has €0(\.00)?, €1(\.00)? short of this total\./)).toBeVisible()
    await expect(price.getByRole('link', { name: 'Top up wallet' })).toBeVisible()
  })

  test('P3 the wallet checkout opens', { tag: '@mutating' }, async ({ page }) => {
    requireState('session', 'organization')

    await page.goto('/admin/settings/billing')
    await page.getByRole('button', { name: 'Top up', exact: true }).click()
    const billing = page.getByRole('tabpanel', { name: 'Billing' })
    const amount = billing.getByRole('spinbutton', { name: 'Amount (EUR, VAT excluded)' })
    const next = billing.getByRole('button', { name: 'Continue to payment', exact: true })

    await amount.fill('0.5')
    await expect(billing.getByText(/^Enter an amount between €1(\.00)? and €[\d,.]+\.$/)).toBeVisible()
    await expect(next).toBeDisabled()

    await amount.fill('10')
    await next.click()
    const summary = billing.locator('.chakra-card__root').filter({ hasText: 'Top-up (VAT excluded)' })
    const net = summary
      .locator('div')
      .filter({ has: page.getByText('Top-up (VAT excluded)', { exact: true }) })
      .last()
    await expect(net).toContainText(/€10(\.00)?$/, { timeout: 60_000 })
    await expect(summary.getByText('VAT', { exact: true })).toBeVisible({ timeout: 60_000 })
    await expect(summary.getByText('Total', { exact: true })).toBeVisible()
    await expect(billing.locator('iframe[name^="__privateStripeFrame"]').first()).toBeVisible({ timeout: 60_000 })
  })
})
