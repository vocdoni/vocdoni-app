import type { Page } from '@playwright/test'
import { expect, test } from '../helpers/fixtures'
import { MailSubjects, newMailbox } from '../helpers/mailhog'
import {
  adminSession,
  expectText,
  mailOrNote,
  readState,
  requireState,
  runPrefix,
  saveState,
  type SmokeMember,
} from './state'

// docs/qa/census.md. M1 (C1) and M2 (C3) have mailboxes the run reads and phones under STG's SMS test prefix
// (+34600000, see README), so the voting and payg cases can use the census C7 makes of them.

test.use({ storageState: adminSession })

const member = (index: number, email: string, phone: string): SmokeMember => ({
  memberNumber: `${runPrefix}-${index}`,
  // Zero-padded: the list sorts by name, which puts M1 and M2 on its first page for C7.
  name: `${runPrefix}-m${String(index).padStart(2, '0')}`,
  surname: 'Smoke',
  email,
  phone,
})

const alias = (m: SmokeMember) => `${m.name} ${m.surname}`

// "Add members" → `item`. The list re-renders as it loads and can drop the menu mid-click, so it is opened again.
const addMembers = async (page: Page, item: RegExp) => {
  await expect(async () => {
    await page.getByRole('button', { name: 'Add members', exact: true }).first().click()
    await page.getByRole('menuitem', { name: item }).click({ timeout: 5_000 })
  }).toPass({ timeout: 60_000 })
}

test.describe('census', () => {
  test('C1 add a member', { tag: '@mutating' }, async ({ page }) => {
    requireState('session', 'organization')
    const m1 = member(1, await newMailbox(`${runPrefix}-m1`), '+34600000101')

    await page.goto('/admin/memberbase/members')
    await addMembers(page, /^Add one member by hand/)
    const fields = {
      name: 'First name (required)',
      surname: 'Last name',
      email: 'Email',
      phone: 'Phone',
      memberNumber: 'Member number',
    } as const
    for (const [field, label] of Object.entries(fields)) {
      await page.getByRole('textbox', { name: label, exact: true }).fill(m1[field as keyof typeof fields])
    }
    await page.getByRole('button', { name: 'Save member', exact: true }).click()
    await expectText(page, `You added ${alias(m1)}.`)
    saveState({ members: [m1] })

    await expect(page.getByRole('row').filter({ hasText: m1.email })).toBeVisible()
    // The stored phone stays hidden on the member's card, never blank (regression, #1395).
    await page.getByRole('button', { name: `Open ${alias(m1)}'s card`, exact: true }).click()
    await expect(page.getByText('Phone number hidden.', { exact: false }).first()).toBeVisible()
  })

  test('C3 import a CSV', { tag: '@mutating' }, async ({ page }) => {
    const { admin, members, organization } = requireState('admin', 'members', 'organization')
    const imported = [
      member(2, await newMailbox(`${runPrefix}-m2`), '+34600000102'),
      ...Array.from({ length: 10 }, (_, i) =>
        member(i + 3, `${runPrefix}-m${i + 3}@example.com`, `+346000001${i + 13}`)
      ),
    ]
    // The row with an invalid phone is held back in the check until it is answered: imported without its phone number (C4).
    const invalidPhone = member(13, `${runPrefix}-m13@example.com`, '12')
    const csv = [
      'memberNumber,name,surname,email,phone',
      ...[...imported, invalidPhone].map((m) => [m.memberNumber, m.name, m.surname, m.email, m.phone].join(',')),
    ].join('\n')
    const added = [...imported, { ...invalidPhone, phone: '' }]

    await page.goto('/admin/memberbase/members')
    await addMembers(page, /^Import a file/)
    await page
      .locator('input[type="file"]')
      .first()
      .setInputFiles({
        name: `${runPrefix}.csv`,
        mimeType: 'text/csv',
        buffer: Buffer.from(csv, 'utf8'),
      })
    // The columns are named after the member fields, so the wizard knows them all and goes straight to the check.
    const review = page.locator('[data-step="review"]')
    await expect(review).toBeVisible()
    // The check runs first: the submit is enabled once it has answered.
    const submit = review.locator('button[type="submit"]')
    await expect(submit).toBeEnabled({ timeout: 60_000 })
    await expect(review.getByText(/This phone number isn.t valid/).first()).toBeVisible()
    await review
      .getByRole('group', { name: alias(invalidPhone), exact: true })
      .getByRole('button', { name: 'Import it without the phone number', exact: true })
      .click()
    await expect(submit).toBeEnabled({ timeout: 60_000 })
    const submittedAt = new Date()
    await submit.click()

    await expect(page.getByRole('heading', { name: 'Import done', exact: true })).toBeVisible({ timeout: 180_000 })
    await expect(
      page
        .locator('dl > div')
        .filter({ has: page.getByRole('term').filter({ hasText: /^new members?$/ }) })
        .getByRole('definition')
    ).toHaveText(String(added.length))
    saveState({ members: [...members, ...added] })

    const mail = await mailOrNote(
      { to: admin.email, subject: MailSubjects.membersImport, since: submittedAt },
      'the import summary mail'
    )
    if (mail) expect(mail.subject).toContain(organization)

    const total = members.length + added.length
    await page.goto('/admin/memberbase/members')
    await expect(page.getByText(new RegExp(`\\d+ of ${total}$`))).toBeVisible()
  })

  test('C7 create a census', { tag: '@mutating' }, async ({ page }) => {
    requireState('session', 'members')
    const [m1, m2] = readState().members ?? []
    test.skip(!m1 || !m2, 'C1 and C3 left fewer than two members')
    const name = `${runPrefix} census`

    await page.goto('/admin/memberbase/members')
    for (const m of [m1, m2]) {
      await page
        .getByRole('row')
        .filter({ hasText: m.email })
        .locator('[data-scope="checkbox"][data-part="control"]')
        .click()
      await expect(page.getByLabel(`Select ${alias(m)}`)).toBeChecked()
    }
    await page.getByRole('button', { name: 'Add to a census', exact: true }).click()
    await page.getByRole('menuitem', { name: 'New census…', exact: true }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('textbox', { name: 'Census name', exact: true }).fill(name)
    await dialog.getByRole('button', { name: 'Create census', exact: true }).click()
    await expectText(page, `You created the census "${name}". It has 2 members.`)
    saveState({ census: { name, size: 2 } })
  })
})
