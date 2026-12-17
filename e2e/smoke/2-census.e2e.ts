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
// (+34600000, see README), so the voting and payg cases can use the group C7 makes of them.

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

test.describe('census', () => {
  test('C1 add a member', { tag: '@mutating' }, async ({ page }) => {
    requireState('session')
    const m1 = member(1, await newMailbox(`${runPrefix}-m1`), '+34600000101')

    await page.goto('/admin/memberbase/members')
    await page.getByRole('button', { name: 'Add Member', exact: true }).click()
    const form = page.getByRole('dialog')
    for (const field of ['memberNumber', 'name', 'surname', 'email', 'phone'] as const) {
      await form.locator(`input[name="${field}"]`).fill(m1[field])
    }
    await form.getByRole('button', { name: 'Save changes', exact: true }).click()
    await expectText(page, 'Member added successfully!')
    saveState({ members: [m1] })

    const row = page.getByRole('row').filter({ hasText: m1.email })
    await expect(row).toBeVisible()
    // The stored phone is masked, never blank (regression, #1395).
    await expect(row.getByText('*********', { exact: true })).toBeVisible()
  })

  test('C3 import a CSV', { tag: '@mutating' }, async ({ page }) => {
    const { admin, members, organization } = requireState('admin', 'members', 'organization')
    const imported = [
      member(2, await newMailbox(`${runPrefix}-m2`), '+34600000102'),
      ...Array.from({ length: 10 }, (_, i) =>
        member(i + 3, `${runPrefix}-m${i + 3}@example.com`, `+346000001${i + 13}`)
      ),
      // The checklist's row with an invalid phone: imported with an empty phone, by design (C4).
      member(13, `${runPrefix}-m13@example.com`, '12'),
    ]
    const csv = [
      'memberNumber,name,surname,email,phone',
      ...imported.map((m) => [m.memberNumber, m.name, m.surname, m.email, m.phone].join(',')),
    ].join('\n')

    await page.goto('/admin/memberbase/members')
    await page.getByTestId('members-import-open').click()
    await page
      .locator('input[type="file"]')
      .first()
      .setInputFiles({
        name: `${runPrefix}.csv`,
        mimeType: 'text/csv',
        buffer: Buffer.from(csv, 'utf8'),
      })
    for (const column of ['memberNumber', 'name', 'surname', 'email', 'phone']) {
      await page.locator(`#${column}`).click()
      await page.getByRole('option', { name: column, exact: true }).first().click()
    }
    const submittedAt = new Date()
    await page.getByRole('button', { name: 'Import Data', exact: true }).click()

    await expect(
      page
        .getByText('Your member data has been imported successfully.')
        .or(page.getByText('Import Completed with Errors'))
        .first()
    ).toBeVisible({ timeout: 180_000 })
    saveState({ members: [...members, ...imported] })

    const mail = await mailOrNote(
      { to: admin.email, subject: MailSubjects.membersImport, since: submittedAt },
      'the import summary mail'
    )
    if (mail) expect(mail.subject).toContain(organization)

    const total = members.length + imported.length
    await page.goto('/admin/memberbase/members')
    await expect(page.getByText(new RegExp(`of ${total} members`))).toBeVisible()
  })

  test('C7 create a group', { tag: '@mutating' }, async ({ page }) => {
    requireState('session', 'members')
    const [m1, m2] = readState().members ?? []
    test.skip(!m1 || !m2, 'C1 and C3 left fewer than two members')
    const name = `${runPrefix} group`

    await page.goto('/admin/memberbase/members')
    for (const m of [m1, m2]) {
      await page
        .getByRole('row')
        .filter({ hasText: m.email })
        .locator('[data-scope="checkbox"][data-part="control"]')
        .click()
      await expect(page.getByLabel(`Select ${alias(m)}`)).toBeChecked()
    }
    await page.getByRole('button', { name: 'Create group', exact: true }).click()
    const drawer = page.getByRole('dialog')
    await expect(drawer.getByText('2 members selected', { exact: true })).toBeVisible()
    await drawer.locator('input[name="title"]').fill(name)
    await drawer.getByRole('button', { name: 'Create group', exact: true }).click()
    await expectText(page, 'Group created successfully')

    await page.goto('/admin/memberbase/groups')
    const card = page.locator('.chakra-card__root').filter({ hasText: name })
    await expect(card.getByRole('button', { name: '2 members', exact: true })).toBeVisible()
    saveState({ group: { name, size: 2 } })
  })
})
