import { makeMembers } from './helpers/data'
import { createSaasClient, saasApiUrl } from './helpers/stripe'
import {
  authenticateVoterWithOtp,
  castQuestion,
  createAndPublishTwoFactorProcess,
  fillBallot,
  importMembers,
  openPublicCount,
  signUpWithOrganization,
  submitBallot,
  trackSignBatches,
  voteQuestion,
  voterScreen,
  walkQuestion,
} from './helpers/flows'
import { expect, prepareContext, test } from './helpers/fixtures'

/**
 * Flow 3 — the process-creation matrix from the manual QA procedure, folded
 * into a single journey.
 *
 * The original checklist crossed census types (memberbase, spreadsheet, web3)
 * with question types and presentations. Two of those axes no longer exist:
 * the wizard only builds memberbase/CSP censuses now, and question type +
 * extended info became per-question settings — every question publishes as its
 * own on-chain election, so one process can carry the whole
 * single/multi × plain/extended matrix at once.
 *
 * The non-weighted single-choice-plain corner is already covered by
 * `voter-journey-all-at-once.e2e.ts`, so this spec takes the rest in one weighted
 * process: single+extended, multi+plain and multi+extended questions, each
 * cast on its own along the walk by a member whose voting power is 7. The
 * weight is asserted at both ends — the voter sees it before voting, and the
 * public results tally 7
 * (not 1) per selected choice — which also proves the memberbase weight column
 * actually reached the census.
 */
test.describe('weighted voting across the question matrix', () => {
  test('a weighted member votes single/multi choice, plain and extended questions in one process', async ({
    page,
    browser,
  }) => {
    // Signup + import + 3-election publish + three casts is the
    // longest journey in the suite; the config's default 5 minutes is sized for
    // single-election flows.
    test.setTimeout(10 * 60_000)

    const seed = String(Date.now()).slice(-6)
    // Distinct weights so a tally of 7 can only mean "the first member's
    // weight", never a coincidental sum of the others (3 + 1, or 1 + 1 + 1).
    const members = makeMembers(3, seed, [7, 3, 1])
    const organizationName = `Weighted Org ${seed}`

    // --- organizer -------------------------------------------------------
    const organizer = await signUpWithOrganization(page, organizationName)
    await importMembers(page, members)

    // Read before the wizard fills the end, so the stored end is checked against the same clock.
    const scheduledAt = Date.now()
    const processId = await createAndPublishTwoFactorProcess(page, {
      title: `E2E matrix ${seed}`,
      weighted: true,
      voterResults: true,
      endsInMinutes: 120,
      // Choice labels are unique across questions on purpose: the results
      // assertions below locate tally rows by them.
      questions: [
        {
          title: 'Board renewal',
          extendedInfo: true,
          choices: [
            { label: 'Approve renewal', description: 'Extends the board mandate for two more years' },
            { label: 'Reject renewal', description: 'Opens a new election for every seat' },
          ],
        },
        {
          title: 'Committee members',
          type: 'multiple',
          choices: [{ label: 'Alice Example' }, { label: 'Bob Example' }],
        },
        {
          title: 'Budget projects',
          type: 'multiple',
          extendedInfo: true,
          choices: [
            { label: 'New park', description: 'Green area next to the river' },
            { label: 'New library', description: 'Extension of the current building' },
          ],
        },
      ],
    })
    expect(processId).toBeTruthy()

    // The wizard's end fields are app-owned, so this proves they reach the backend; closing is proven in Vitest.
    const saas = createSaasClient(saasApiUrl())
    const token = await saas.login(organizer.email, organizer.password)
    const { endDate } = await saas.getProcess(token, processId)
    // The wizard fills the end somewhere between these two instants, at minute resolution
    expect(Date.parse(endDate)).toBeGreaterThanOrEqual(scheduledAt + 119 * 60_000)
    expect(Date.parse(endDate)).toBeLessThanOrEqual(Date.now() + 122 * 60_000)

    // --- voter -----------------------------------------------------------
    const voterContext = await browser.newContext()
    await prepareContext(voterContext)
    const voter = await voterContext.newPage()

    try {
      const [member] = members // weight 7

      await voter.goto(`/processes/${processId}`)
      await expect(voter.getByRole('heading', { name: `E2E matrix ${seed}` }).first()).toBeVisible()

      const signBatches = trackSignBatches(voter)
      await authenticateVoterWithOtp(voter, member)

      // Extended info made it through publish: the per-choice descriptions the
      // wizard stored as metadata render on the ballot (readable once identified).
      await expect(walkQuestion(voter, true).getByText('Extends the board mandate for two more years')).toBeVisible()

      // A single-choice pick, a full multi-choice selection and a partial one,
      // each question cast on its own.
      await fillBallot(voter, { question: 0, type: 'single', choices: [1] }) // Reject renewal
      // The census weight reached the voter session: the note under "Vote" says what the vote counts.
      await expect(walkQuestion(voter, true).locator('[data-scope="action-bar"]')).toContainText(/Your vote counts 7/)
      await castQuestion(voter)
      await voteQuestion(voter, { question: 1, type: 'multiple', choices: [0, 1] }) // Alice + Bob
      // The last cast leaves nothing to vote: it lands on the summary.
      await fillBallot(voter, { question: 2, type: 'multiple', choices: [0] }) // New park
      await submitBallot(voter)
      await expect(voterScreen(voter, 'summary')).toBeVisible()
      // Each cast signed its question alone.
      expect(signBatches).toEqual([1, 1, 1])
    } finally {
      await voterContext.close()
    }

    // --- observer --------------------------------------------------------
    // A fresh anonymous context (a voter's CSP session does not survive a
    // reload): the ballots really reached the chain if the public page reports
    // them — and reports them *weighted*.
    const observerContext = await browser.newContext()
    await prepareContext(observerContext)
    try {
      const observer = await observerContext.newPage()
      await observer.goto(`/processes/${processId}`)

      // One ballot was cast (the count is ballots, not weight; "at least", as each question is cast alone)...
      await expect(await openPublicCount(observer)).toContainText(/\b1\b/, { timeout: 120_000 })

      // ...but every selected choice tallies the voter's weight of 7. This is
      // the weighted-census assertion: a non-weighted census would read 1.
      const results = voterScreen(observer, 'results')

      // The innermost div holding the choice label is its tally row (ancestors
      // match `hasText` too, so `.last()`: document order puts the deepest
      // match at the end). The bars are the organiser's, so a weighted count
      // carries its unit.
      const tallyRow = (choice: string) => results.locator('div').filter({ hasText: choice }).last()

      await expect(tallyRow('Reject renewal')).toContainText(/(?<!\d)7 weighted votes/)
      await expect(tallyRow('Approve renewal')).toContainText(/(?<!\d)0 weighted votes/)
      await expect(tallyRow('Alice Example')).toContainText(/(?<!\d)7 weighted votes/)
      await expect(tallyRow('Bob Example')).toContainText(/(?<!\d)7 weighted votes/)
      await expect(tallyRow('New park')).toContainText(/(?<!\d)7 weighted votes/)
      await expect(tallyRow('New library')).toContainText(/(?<!\d)0 weighted votes/)
    } finally {
      await observerContext.close()
    }
  })
})
