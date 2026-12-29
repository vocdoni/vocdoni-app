import type { Page } from '@playwright/test'
import { checkCheckbox, expect, fillPinInput, selectComboboxOption, test } from '../helpers/fixtures'
import { MailSubjects, newMailbox } from '../helpers/mailhog'
import {
  adminSession,
  codeWithResend,
  expectText,
  requireState,
  runPassword,
  runPrefix,
  saveSession,
  saveState,
  wrongCode,
} from './state'

// docs/qa/auth.md. A1-A2 set up the run's account (README: a run with no account first runs them).

const signIn = async (page: Page, email: string, password: string): Promise<void> => {
  await page.locator('input[name="email"]').fill(email)
  await page.locator('input[name="password"]').fill(password)
  await page.getByRole('button', { name: 'Log In', exact: true }).click()
}

test.describe('auth', () => {
  test('A1 sign up with a password', { tag: '@mutating' }, async ({ page }) => {
    const email = await newMailbox(`${runPrefix}-admin`)
    const password = runPassword('admin')
    const firstName = 'QA'

    await page.goto('/account/signin')
    await page.getByRole('link', { name: 'Sign up', exact: true }).click()
    await page.locator('input[name="firstName"]').fill(firstName)
    await page.locator('input[name="lastName"]').fill(runPrefix)
    await page.locator('input[name="email"]').fill(email)
    await page.locator('input[name="password"]').fill(password)
    await checkCheckbox(page.locator('fieldset').filter({ has: page.locator('input[name="terms"]') }))

    const submittedAt = new Date()
    await page.getByRole('button', { name: 'Create my account', exact: true }).click()
    await page.waitForURL(/\/account\/verify/)
    saveState({ admin: { email, password, firstName } })

    const code = await codeWithResend(
      { to: email, subject: MailSubjects.accountVerification, since: submittedAt },
      () => page.getByRole('button', { name: 'Resend Email', exact: true }).click()
    )
    expect(code).toMatch(/^[A-Za-z0-9]{6}$/)

    await fillPinInput(page.locator('body'), wrongCode(code))
    await expectText(page, 'The code you entered is incorrect. Please try again.')

    await fillPinInput(page.locator('body'), code)
    await expectText(page, 'Email verified successfully')
    await page.waitForURL(/\/account\/create-organization/)
    await expect(page.locator('input[name="name"]')).toBeVisible()
    await saveSession(page)
  })

  test.describe(() => {
    test.use({ storageState: adminSession })

    test('A2 create the organization', { tag: '@mutating' }, async ({ page }) => {
      requireState('admin', 'session')
      const name = `${runPrefix} org`

      await page.goto('/account/create-organization')
      await expect(page.locator('input[name="name"]')).toBeVisible()
      await page.fill('input[name="name"]', name)
      await selectComboboxOption(page, page.locator('#size'), '0-100')
      await page.locator('#type').click()
      await page.getByRole('option').first().click()
      await selectComboboxOption(page, page.locator('#country'), /Spain/)

      await page.getByRole('button', { name: 'Create organization', exact: true }).click()
      await expectText(page, 'Organization created successfully', 120_000)
      await page.waitForURL(/\/admin/)
      saveState({ organization: name })
      await saveSession(page)
    })
  })

  test('A4 sign in with a password', async ({ page }) => {
    const { admin, organization } = requireState('admin', 'organization')

    await page.goto('/account/signin')
    await signIn(page, admin.email, admin.password)
    await page.waitForURL(/\/admin/)
    await expect(page.getByText(organization).first()).toBeVisible()
    await saveSession(page)
  })

  test('A5 wrong password', async ({ page }) => {
    const { admin } = requireState('admin')

    await page.goto('/account/signin')
    await signIn(page, admin.email, `${admin.password}-wrong`)
    await expect(page.locator('form').getByRole('alert')).toContainText('Wrong email or password')
    const button = page.getByRole('button', { name: 'Log In', exact: true })
    await expect(button).toBeEnabled()
    await expect(button).not.toHaveAttribute('data-loading')
    await expect(page).toHaveURL(/\/account\/signin/)
  })

  test.describe(() => {
    test.use({ storageState: adminSession })

    test('A6 log out, and come back to the page you wanted', async ({ page }) => {
      const { admin } = requireState('admin', 'session', 'organization')

      await page.goto('/admin')
      await page
        .getByRole('button', { name: new RegExp(admin.firstName) })
        .first()
        .click()
      await page.getByRole('button', { name: 'Logout', exact: true }).click()
      await page.waitForURL(/\/account\/signin/)

      await page.goto('/en/admin/memberbase')
      await page.waitForURL(/\/account\/signin/)
      await signIn(page, admin.email, admin.password)
      await page.waitForURL(/\/admin/)
      await saveSession(page)
      await expect(page).toHaveURL(/\/admin\/memberbase/)
    })
  })

  test("A13 the API accepts the SDK's client header", async ({ request }) => {
    const response = await request.fetch(`${(process.env.SAAS_URL ?? '').replace(/\/$/, '')}/info`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://example.com',
        'Access-Control-Request-Method': 'GET',
        'Access-Control-Request-Headers': 'x-vocdoni-client',
      },
    })
    const allowed = (response.headers()['access-control-allow-headers'] ?? '').toLowerCase().split(/\s*,\s*/)
    expect(allowed).toContain('x-vocdoni-client')
  })
})
