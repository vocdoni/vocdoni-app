import userEvent from '@testing-library/user-event'
import type { Table as FileTable } from '~components/Spreadsheet/readTable'
import type { MemberCheckRow } from '~queries/member-imports'
import { render, screen } from '~src/test-utils'
import type { ColumnTarget } from './autoMatch'
import { type CheckAnswers, buildCheckPlan } from './checkPlan'
import { CheckStep, type CheckStepProps } from './CheckStep'
import { detectIssues, type MemberRecord } from './detectIssues'

const NO_ANSWERS: CheckAnswers = { keeps: {}, without: {}, out: new Set() }
const targets: ColumnTarget[] = ['name', 'email', 'birthDate', 'memberNumber']

const tableOf = (records: MemberRecord[]): FileTable => ({
  fileName: 'members.csv',
  header: ['Name', 'Email', 'Birth date', 'Number'],
  rows: records.map((record) => [
    record.name ?? '',
    record.email ?? '',
    record.birthDate ?? '',
    record.memberNumber ?? '',
  ]),
  rowNumbers: records.map((_, index) => index + 2),
  headerRowNumber: 1,
  autoHeaderRowNumber: 1,
  grid: [],
  gridFirstRowNumber: 1,
  fixes: [],
})

const verdict = (status: MemberCheckRow['status'], extra: Partial<MemberCheckRow> = {}): MemberCheckRow => ({
  status,
  ...extra,
})

type SetupOptions = Partial<Omit<CheckStepProps, 'table' | 'targets' | 'records' | 'report' | 'plan'>> & {
  records: MemberRecord[]
  verdicts: MemberCheckRow[]
  answers?: CheckAnswers
  memberTotal?: number
}

const setup = ({ records, verdicts, answers = NO_ANSWERS, memberTotal = 0, ...overrides }: SetupOptions) => {
  const report = detectIssues(records)
  const plan = buildCheckPlan({ report, verdicts, answers, memberTotal })
  const callbacks = {
    onRetry: vi.fn(),
    onKeep: vi.fn(),
    onWithout: vi.fn(),
    onOut: vi.fn(),
    onFix: vi.fn(),
    onBack: vi.fn(),
    onCancel: vi.fn(),
    onSubmit: vi.fn(),
  }
  const props: CheckStepProps = {
    table: tableOf(records),
    targets,
    records,
    report,
    plan,
    answers,
    hasKey: true,
    hasUncompared: false,
    checking: false,
    checkError: null,
    submitting: false,
    ...callbacks,
    ...overrides,
  }
  render(<CheckStep {...props} />)
  return { ...callbacks, plan, report }
}

describe('CheckStep', () => {
  it('shows the counts in the tiles and switches the list to the selected group', async () => {
    const user = userEvent.setup()
    setup({
      records: [
        { name: 'Ada', surname: 'New', email: 'ada@x.org' },
        { name: 'Cy', surname: 'Changed', email: 'cy@x.org' },
        { name: 'Dee', surname: 'Same', email: 'dee@x.org' },
        { name: 'Eve', surname: 'Bad', email: 'not-an-email' },
      ],
      verdicts: [
        verdict('new'),
        verdict('changed', { memberId: 'm2', changes: [{ field: 'email', from: 'old@x.org' }] }),
        verdict('unchanged', { memberId: 'm3' }),
        verdict('new'),
      ],
      memberTotal: 3,
    })

    // Review is the first group with rows to answer, so its fix card is listed
    expect(screen.getByText(/1 to fix here · 0 kept in Members for later/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save the fix' })).toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: /^Change/ }))
    expect(screen.getByText('old@x.org')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save the fix' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: /^New/ }))
    expect(screen.getByText('Ada New')).toBeInTheDocument()
    expect(screen.queryByText('Cy Changed')).not.toBeInTheDocument()
  })

  it('lists 25 rows per page and pages through the rest', async () => {
    const user = userEvent.setup()
    const records = Array.from({ length: 30 }, (_, index) => ({ name: `Member ${index + 1}` }))
    setup({ records, verdicts: records.map(() => verdict('new')) })

    expect(screen.getByText('Member 25')).toBeInTheDocument()
    expect(screen.queryByText('Member 26')).not.toBeInTheDocument()
    expect(screen.getByText('1–25 of 30')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Next page' }))
    expect(screen.getByText('Member 26')).toBeInTheDocument()
    expect(screen.queryByText('Member 1')).not.toBeInTheDocument()
  })

  it('calls back with the row for each fix card action', async () => {
    const user = userEvent.setup()
    const records = [
      { name: 'Ana', surname: 'Fix', email: 'bad' },
      { name: 'Bo', surname: 'Dup', memberNumber: '7' },
      { name: 'Bo', surname: 'Twin', memberNumber: '7' },
    ]
    const { onWithout, onOut, onFix, onKeep, report } = setup({
      records,
      verdicts: records.map(() => verdict('new')),
    })

    await user.click(screen.getByRole('button', { name: 'Import it without email' }))
    expect(onWithout).toHaveBeenCalledWith(0, 'email')

    const email = screen.getByRole('textbox', { name: 'Email' })
    await user.clear(email)
    await user.type(email, 'ana@x.org')
    await user.click(screen.getByRole('button', { name: 'Save the fix' }))
    expect(onFix).toHaveBeenCalledWith(0, 'email', 'ana@x.org')

    const dontImport = screen.getAllByRole('button', { name: 'Don’t import it' })
    await user.click(dontImport[0])
    expect(onOut).toHaveBeenCalledWith(0, true)

    const keep = screen.getAllByRole('button', { name: 'Keep this one' })
    await user.click(keep[1])
    expect(onKeep).toHaveBeenCalledWith(report.duplicates[0].id, 2)
  })

  it('moves focus to the next card when Enter saves a fix', async () => {
    const user = userEvent.setup()
    const records = [
      { name: 'Ana', surname: 'One', email: 'bad1' },
      { name: 'Bo', surname: 'Two', email: 'bad2' },
    ]
    const { onFix } = setup({ records, verdicts: records.map(() => verdict('new')) })

    const [first, second] = screen.getAllByRole('textbox', { name: 'Email' })
    await user.clear(first)
    await user.type(first, 'ana@x.org{Enter}')

    expect(onFix).toHaveBeenCalledWith(0, 'email', 'ana@x.org')
    expect(second).toHaveFocus()
  })

  it('shows a queued card with its reason and only the import actions', async () => {
    const user = userEvent.setup()
    const { onOut } = setup({
      records: [{ name: 'Cy', surname: 'Queued', email: 'cy@x.org' }],
      verdicts: [verdict('review', { reason: 'nameMatch', memberId: 'm1' })],
    })

    expect(screen.getByText('A member you have has this name, but other details differ.')).toBeInTheDocument()
    expect(screen.getByText('You will answer this in Members, after the import.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save the fix' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Import it without email' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Don’t import it' }))
    expect(onOut).toHaveBeenCalledWith(0, true)
  })

  it('says what the import sends in its button', async () => {
    const addOnly = setup({
      records: [{ name: 'A' }, { name: 'B' }],
      verdicts: [verdict('new'), verdict('new')],
    })
    expect(addOnly.plan.submit).toEqual({ add: 2, update: 0 })
    expect(await screen.findByRole('button', { name: 'Import 2 new members' })).toBeEnabled()
  })

  it('says update-only in its button', async () => {
    setup({
      records: [{ name: 'A', email: 'a@x.org' }],
      verdicts: [verdict('changed', { memberId: 'm1', changes: [{ field: 'email', from: 'b@x.org' }] })],
    })
    expect(await screen.findByRole('button', { name: 'Update 1 member' })).toBeEnabled()
  })

  it('says both in its button', async () => {
    setup({
      records: [{ name: 'A' }, { name: 'B', email: 'b@x.org' }, { name: 'C', email: 'c@x.org' }],
      verdicts: [
        verdict('new'),
        verdict('changed', { memberId: 'm1', changes: [{ field: 'email', from: 'x@x.org' }] }),
        verdict('changed', { memberId: 'm2', changes: [{ field: 'email', from: 'y@x.org' }] }),
      ],
    })
    expect(await screen.findByRole('button', { name: 'Import 1 new member and update 2' })).toBeEnabled()
  })

  it('disables the button when nothing is sent', async () => {
    setup({
      records: [{ name: 'A', email: 'a@x.org' }],
      verdicts: [verdict('unchanged', { memberId: 'm1' })],
    })
    expect(await screen.findByRole('button', { name: 'Nothing to import' })).toBeDisabled()
  })

  it('shows the rules that apply to the file', async () => {
    setup({
      records: [{ name: 'A', email: 'a@x.org' }],
      verdicts: [verdict('changed', { memberId: 'm1', changes: [{ field: 'email', from: 'b@x.org' }] })],
      memberTotal: 5,
      hasKey: false,
      hasUncompared: true,
    })

    expect(await screen.findByText(/An empty cell never erases a value you already have/)).toBeInTheDocument()
    expect(screen.getByText(/4 members you have are not in the file. They are untouched./)).toBeInTheDocument()
    expect(screen.getByText(/We can’t tell who you already have/)).toBeInTheDocument()
    expect(screen.getByText(/Mobiles and passwords can’t be compared/)).toBeInTheDocument()
  })

  it('hides the key and comparison rules when they do not apply', async () => {
    setup({
      records: [{ name: 'A' }],
      verdicts: [verdict('new')],
      memberTotal: 0,
    })

    expect(await screen.findByRole('radio', { name: /^New/ })).toBeInTheDocument()
    expect(screen.queryByText(/We can’t tell who you already have/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Mobiles and passwords/)).not.toBeInTheDocument()
    expect(screen.queryByText(/An empty cell never erases/)).not.toBeInTheDocument()
  })

  it('shows a progress bar and no tiles while the dry run is in flight', async () => {
    setup({ records: [{ name: 'A' }], verdicts: [], checking: true })

    expect(screen.getByRole('progressbar')).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: /^New/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Nothing to import' })).toBeDisabled()
  })

  it('shows a retryable error when the dry run fails', async () => {
    const user = userEvent.setup()
    const { onRetry } = setup({
      records: [{ name: 'A' }],
      verdicts: [],
      checkError: new Error('Network down'),
    })

    expect(screen.getByRole('alert')).toHaveTextContent('The file could not be checked.')
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })
})
