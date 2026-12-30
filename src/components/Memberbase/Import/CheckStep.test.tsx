import userEvent from '@testing-library/user-event'
import type { Table as FileTable } from '~components/Spreadsheet/readTable'
import type { MemberCheckRow } from '~queries/member-imports'
import { render, screen, within } from '~src/test-utils'
import type { ColumnTarget } from './autoMatch'
import { type CheckAnswers, buildCheckPlan } from './checkPlan'
import { CheckStep, type CheckStepProps } from './CheckStep'
import { detectIssues, type MemberRecord } from './detectIssues'

vi.mock('~utils/csv', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~utils/csv')>()),
  downloadTextFile: vi.fn(),
}))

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

/** The props of the step for these records, verdicts and answers, with the callbacks as mocks */
const propsFor = ({ records, verdicts, answers = NO_ANSWERS, memberTotal = 0, ...overrides }: SetupOptions) => {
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
  return { props, callbacks, report, plan }
}

const setup = (options: SetupOptions) => {
  const built = propsFor(options)
  const view = render(<CheckStep {...built.props} />)
  return { ...built, ...view }
}

describe('CheckStep', () => {
  it('counts in the To review tile only the queued rows kept in Members, not the ones left out', async () => {
    setup({
      records: [{ name: 'Ana' }, { name: 'Pere' }],
      verdicts: [
        verdict('review', { memberId: 'm1', reason: 'nameMatch' }),
        verdict('review', { memberId: 'm2', reason: 'nameMismatch' }),
      ],
      answers: { ...NO_ANSWERS, out: new Set([1]) },
    })

    expect(await screen.findByText(/· 1 kept in Members for later/)).toBeInTheDocument()
  })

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

    await user.click(screen.getByRole('radio', { name: /^\d+\s*Changing/ }))
    expect(screen.getByText('old@x.org')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save the fix' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: /^\d+\s*New/ }))
    expect(screen.getByRole('cell', { name: 'Ada' })).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'New' })).toBeInTheDocument()
    expect(screen.queryByRole('cell', { name: 'Changed' })).not.toBeInTheDocument()
  })

  it('lists a change to a kept extra column with its file value, and no phone or password change', async () => {
    const user = userEvent.setup()
    const records = [{ name: 'Ada', surname: 'Puig', email: 'ada@x.org' }]
    const { props } = propsFor({
      records,
      verdicts: [
        verdict('changed', {
          memberId: 'm1',
          changes: [
            { field: 'other.Club', from: 'Nord' },
            { field: 'phone', from: '600000000' },
          ],
        }),
      ],
    })
    render(
      <CheckStep
        {...props}
        table={{ ...props.table, header: ['Name', 'Email', 'Club'], rows: [['Ada', 'ada@x.org', 'Sud']] }}
        targets={['name', 'email', 'extra']}
      />
    )

    await user.click(screen.getByRole('radio', { name: /^\d+\s*Changing/ }))
    expect(screen.getByText('Club')).toBeInTheDocument()
    expect(screen.getByText('Nord')).toBeInTheDocument()
    expect(screen.getByText('Sud')).toBeInTheDocument()
    expect(screen.queryByText('600000000')).toBeNull()
  })

  it('shows the file value of the column a change to a duplicate extra key belongs to', async () => {
    const user = userEvent.setup()
    const records = [{ name: 'Ada', surname: 'Puig', email: 'ada@x.org' }]
    const { props } = propsFor({
      records,
      verdicts: [verdict('changed', { memberId: 'm1', changes: [{ field: 'other.Club (2)', from: 'Old' }] })],
    })
    render(
      <CheckStep
        {...props}
        table={{
          ...props.table,
          header: ['Name', 'Email', 'Club.', 'Club'],
          rows: [['Ada', 'ada@x.org', 'First', 'Second']],
        }}
        targets={['name', 'email', 'extra', 'extra']}
      />
    )

    await user.click(screen.getByRole('radio', { name: /^\d+\s*Changing/ }))
    expect(screen.getByText('Club (2)')).toBeInTheDocument()
    expect(screen.getByText('Second')).toBeInTheDocument()
    expect(screen.queryByText('First')).toBeNull()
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
    const { callbacks, report } = setup({ records, verdicts: records.map(() => verdict('new')) })

    await user.click(await screen.findByRole('button', { name: 'Import it without email' }))
    expect(callbacks.onWithout).toHaveBeenCalledWith(0, 'email', true)

    const email = screen.getByRole('textbox', { name: 'Email' })
    await user.clear(email)
    await user.type(email, 'ana@x.org')
    await user.click(screen.getByRole('button', { name: 'Save the fix' }))
    expect(callbacks.onFix).toHaveBeenCalledWith(0, 'email', 'ana@x.org')

    const dontImport = screen.getAllByRole('button', { name: 'Don’t import it' })
    await user.click(dontImport[0])
    expect(callbacks.onOut).toHaveBeenCalledWith(0, true)

    const keep = screen.getAllByRole('button', { name: /^Keep this one/ })
    await user.click(keep[1])
    expect(callbacks.onKeep).toHaveBeenCalledWith(report.duplicates[0].id, 2)
  })

  it('moves focus to the next card when Enter saves a fix', async () => {
    const user = userEvent.setup()
    const records = [
      { name: 'Ana', surname: 'One', email: 'bad1' },
      { name: 'Bo', surname: 'Two', email: 'bad2' },
    ]
    const { callbacks } = setup({ records, verdicts: records.map(() => verdict('new')) })

    const [first, second] = screen.getAllByRole('textbox', { name: 'Email' })
    await user.clear(first)
    await user.type(first, 'ana@x.org{Enter}')

    expect(callbacks.onFix).toHaveBeenCalledWith(0, 'email', 'ana@x.org')
    expect(second).toHaveFocus()
  })

  it('moves focus to the next page when Enter saves the last fix of a page', async () => {
    const user = userEvent.setup()
    // Each row has its own email: a shared one would make the file's duplicates group them
    const records = Array.from({ length: 26 }, (_, index) => ({ name: `Ana ${index + 1}`, email: `bad${index}` }))
    setup({ records, verdicts: records.map(() => verdict('new')) })

    const inputs = screen.getAllByRole('textbox', { name: 'Email' })
    expect(inputs).toHaveLength(25)
    await user.clear(inputs[24])
    await user.type(inputs[24], 'ana@x.org{Enter}')

    expect(await screen.findByText('Row 27')).toBeInTheDocument()
    expect(screen.getAllByRole('textbox', { name: 'Email' })[0]).toHaveFocus()
  })

  it('shows an inline fix error and does not save an invalid email', async () => {
    const user = userEvent.setup()
    const { callbacks } = setup({
      records: [{ name: 'Ana', surname: 'Fix', email: 'bad' }],
      verdicts: [verdict('new')],
    })

    const email = screen.getByRole('textbox', { name: 'Email' })
    await user.clear(email)
    await user.type(email, 'nope')
    await user.click(screen.getByRole('button', { name: 'Save the fix' }))

    expect(callbacks.onFix).not.toHaveBeenCalled()
    expect(email).toBeInvalid()
    expect(screen.getAllByText('This email isn’t valid. Fix it, or import without it.').length).toBeGreaterThan(0)
  })

  it('shows a status line after an answer and moves focus on', async () => {
    const user = userEvent.setup()
    setup({
      records: [{ name: 'Ana', surname: 'Fix', email: 'bad' }],
      verdicts: [verdict('new')],
    })

    await user.click(screen.getByRole('button', { name: 'Import it without email' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Row 2 will be imported without its email.')
  })

  it('lists a row imported without a value as answered, and takes it back with Look at it again', async () => {
    const user = userEvent.setup()
    const records = [{ name: 'Ana', surname: 'Fix', email: 'bad' }]
    const verdicts = [verdict('new')]
    const { callbacks, rerender } = setup({ records, verdicts })

    // Pick the review group explicitly, from another tile: the default group moves once the row leaves review
    await user.click(screen.getByRole('radio', { name: /^\d+\s*New/ }))
    await user.click(screen.getByRole('radio', { name: /^\d+\s*To review/ }))
    await user.click(screen.getByRole('button', { name: 'Import it without email' }))
    expect(callbacks.onWithout).toHaveBeenCalledWith(0, 'email', true)

    // The parent records the answer, and the row leaves review
    const answers: CheckAnswers = { keeps: {}, without: { 0: ['email'] }, out: new Set() }
    const next = propsFor({ records, verdicts, answers })
    rerender(<CheckStep {...next.props} onWithout={callbacks.onWithout} />)

    expect(screen.getByText('Imported without email')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Look at it again' }))
    expect(callbacks.onWithout).toHaveBeenLastCalledWith(0, 'email', false)
  })

  it('stays on the review group after its last row is answered, and keeps the answer when the tile is picked again', async () => {
    const user = userEvent.setup()
    const records = [
      { name: 'Ana', surname: 'Fix', email: 'bad' },
      { name: 'Bo', surname: 'New' },
    ]
    const verdicts = [verdict('new'), verdict('new')]
    const { callbacks, rerender } = setup({ records, verdicts })

    await user.click(screen.getByRole('button', { name: 'Import it without email' }))
    const answers: CheckAnswers = { keeps: {}, without: { 0: ['email'] }, out: new Set() }
    const next = propsFor({ records, verdicts, answers })
    rerender(<CheckStep {...next.props} onWithout={callbacks.onWithout} />)

    expect(screen.getByText('Imported without email')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /^\d+\s*To review/ })).toBeChecked()
    await user.click(screen.getByRole('radio', { name: /^\d+\s*To review/ }))
    expect(screen.getByText('Imported without email')).toBeInTheDocument()
  })

  it('takes a left-out row back to review with onOut, and a duplicate row back with onKeep', async () => {
    const user = userEvent.setup()
    const outRecords = [{ name: 'Ana', surname: 'Out', email: 'bad' }]
    const { callbacks, unmount } = setup({
      records: outRecords,
      verdicts: [verdict('new')],
      answers: { keeps: {}, without: {}, out: new Set([0]) },
    })
    expect(screen.getByText('Not imported')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Look at it again' }))
    expect(callbacks.onOut).toHaveBeenCalledWith(0, false)
    unmount()

    const dupRecords = [
      { name: 'Bo', surname: 'Dup', memberNumber: '7' },
      { name: 'Bo', surname: 'Twin', memberNumber: '7' },
    ]
    const dup = setup({
      records: dupRecords,
      verdicts: dupRecords.map(() => verdict('new')),
      answers: { keeps: { '0:memberNumber': 0 }, without: {}, out: new Set() },
    })
    expect(screen.getByText('Kept')).toBeInTheDocument()
    // The kept row's own undo: the dropped row's one is the second
    await user.click(screen.getAllByRole('button', { name: /^Look at it again, row/ })[0])
    expect(dup.callbacks.onKeep).toHaveBeenCalledWith('0:memberNumber', null)
  })

  it('downloads the rows to review with their problems', async () => {
    const user = userEvent.setup()
    const { downloadTextFile } = await import('~utils/csv')
    setup({
      records: [
        { name: 'Ana', surname: 'Fix', email: 'bad' },
        { name: 'Cy', surname: 'Queued', email: 'cy@x.org' },
      ],
      verdicts: [verdict('new'), verdict('review', { reason: 'nameMatch', memberId: 'm1' })],
    })

    await user.click(screen.getByRole('button', { name: 'Download these 2 rows' }))
    expect(downloadTextFile).toHaveBeenCalledWith(
      'members-import-check.csv',
      expect.stringContaining('Problem'),
      'text/csv;charset=utf-8'
    )
  })

  it('groups the rows of a file duplicate on one card', async () => {
    setup({
      records: [
        { name: 'Bo', surname: 'Dup', memberNumber: '7' },
        { name: 'Bo', surname: 'Twin', memberNumber: '7' },
      ],
      verdicts: [verdict('new'), verdict('new')],
    })

    expect(await screen.findAllByRole('button', { name: /^Keep this one/ })).toHaveLength(2)
    expect(screen.getAllByText(/^Same /)).toHaveLength(1)
  })

  it('shows a duplicate settled by elimination as kept, with no keep button', async () => {
    setup({
      records: [
        { name: 'Bo', surname: 'Dup', memberNumber: '7' },
        { name: 'Bo', surname: 'Twin', memberNumber: '7' },
      ],
      verdicts: [verdict('new'), verdict('new')],
      answers: { keeps: {}, without: {}, out: new Set([1]) },
    })

    expect(await screen.findByText('Kept')).toBeInTheDocument()
    expect(screen.getByText('Not imported')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Keep this one/ })).not.toBeInTheDocument()
  })

  it('keeps the row left out of a kept group on the other row, not on the one left out', async () => {
    setup({
      records: [
        { name: 'Bo', surname: 'Dup', memberNumber: '7' },
        { name: 'Bo', surname: 'Twin', memberNumber: '7' },
      ],
      verdicts: [verdict('new'), verdict('new')],
      answers: { keeps: { '0:memberNumber': 0 }, without: {}, out: new Set([0]) },
    })

    const twin = (await screen.findByText('Bo · Twin · 7')).closest('li')!
    expect(within(twin).getByText('Kept')).toBeInTheDocument()
    const dup = screen.getByText('Bo · Dup · 7').closest('li')!
    expect(within(dup).getByText('Not imported')).toBeInTheDocument()
  })

  it('names each duplicate row button after its row', async () => {
    setup({
      records: [
        { name: 'Bo', surname: 'Dup', memberNumber: '7' },
        { name: 'Bo', surname: 'Twin', memberNumber: '7' },
      ],
      verdicts: [verdict('new'), verdict('new')],
    })

    expect(await screen.findByRole('button', { name: 'Keep this one, row 2' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Don’t import it, row 3' })).toBeInTheDocument()
  })

  it('keeps each value a row was imported without, and takes back one at a time', async () => {
    const user = userEvent.setup()
    const records = [{ name: 'Ana', surname: 'Fix', email: 'bad', phone: '123' }]
    const verdicts = [verdict('new')]
    const { callbacks, rerender } = setup({ records, verdicts })

    await user.click(screen.getByRole('radio', { name: /^\d+\s*New/ }))
    await user.click(screen.getByRole('radio', { name: /^\d+\s*To review/ }))
    await user.click(screen.getByRole('button', { name: 'Import it without email' }))
    await user.click(screen.getByRole('button', { name: 'Import it without the phone number' }))

    const answers: CheckAnswers = { keeps: {}, without: { 0: ['email', 'phone'] }, out: new Set() }
    const next = propsFor({ records, verdicts, answers })
    rerender(<CheckStep {...next.props} onWithout={callbacks.onWithout} />)

    expect(screen.getByText('Imported without email')).toBeInTheDocument()
    expect(screen.getByText('Imported without the phone number')).toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: 'Look at it again' })[0])
    expect(callbacks.onWithout).toHaveBeenLastCalledWith(0, 'email', false)
  })

  it('names the import unavailable, not checking, when the dry run failed', async () => {
    setup({ records: [{ name: 'A' }], verdicts: [], checkError: new Error('Network down') })

    const submit = await screen.findByRole('button', { name: 'Import' })
    expect(submit).toHaveAttribute('aria-disabled', 'true')
    expect(screen.queryByRole('button', { name: 'Checking the file' })).not.toBeInTheDocument()
  })

  it('shows the empty state of a group with no rows', async () => {
    const user = userEvent.setup()
    setup({ records: [{ name: 'A' }], verdicts: [verdict('new')] })

    await user.click(screen.getByRole('radio', { name: /^\d+\s*Same/ }))
    expect(screen.getByText('No member is already the same.')).toBeInTheDocument()
  })

  it('shows no summary sentence over the tiles, nor a line about the buttons', async () => {
    setup({
      records: [{ name: 'A' }, { name: 'B' }, { name: 'C', email: 'c@x.org' }],
      verdicts: [
        verdict('new'),
        verdict('new'),
        verdict('changed', { memberId: 'm1', changes: [{ field: 'email', from: 'x@x.org' }] }),
      ],
    })

    expect(await screen.findByRole('radio', { name: /^\d+\s*New/ })).toBeInTheDocument()
    expect(screen.queryByText(/Your file has/)).not.toBeInTheDocument()
    expect(screen.queryByText('Nothing has changed yet.')).not.toBeInTheDocument()
  })

  it('says an empty cell keeps the value you have on the Changing tab only', async () => {
    const user = userEvent.setup()
    setup({
      records: [{ name: 'A', email: 'a@x.org' }, { name: 'B' }],
      verdicts: [
        verdict('new'),
        verdict('changed', { memberId: 'm1', changes: [{ field: 'email', from: 'b@x.org' }] }),
      ],
    })

    await user.click(await screen.findByRole('radio', { name: /^\d+\s*Changing/ }))
    expect(screen.getByText(/An empty cell never erases a value you already have/)).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: /^\d+\s*New/ }))
    expect(screen.queryByText(/An empty cell never erases/)).not.toBeInTheDocument()
  })

  it('leaves a column out when only a row left out of the import has a value for it', async () => {
    const user = userEvent.setup()
    setup({
      records: [
        { name: 'Ada', surname: 'Puig', email: 'not-an-email', phone: '600111222' },
        { name: 'Joan', surname: 'Mas', email: 'joan@x.org' },
      ],
      verdicts: [verdict('new'), verdict('new')],
      answers: { keeps: {}, without: {}, out: new Set([0]) },
    })

    await user.click(await screen.findByRole('radio', { name: /^\d+\s*New/ }))
    expect(screen.getByRole('cell', { name: 'Joan' })).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Phone', hidden: true })).not.toBeInTheDocument()
  })

  it('says a member in a running census gets the code at the new email or phone number, on the Changing tab', async () => {
    const user = userEvent.setup()
    const { props } = propsFor({
      records: [{ name: 'A', email: 'a@x.org' }],
      verdicts: [verdict('changed', { memberId: 'm1', changes: [{ field: 'email', from: 'b@x.org' }] })],
    })
    render(<CheckStep {...props} />)

    await user.click(await screen.findByRole('radio', { name: /^\d+\s*Changing/ }))
    expect(screen.getByText(/already in the census of a vote in progress/)).toBeInTheDocument()
  })

  it('leaves the running-census note out when the file has no email or phone column', async () => {
    const user = userEvent.setup()
    const { props } = propsFor({
      records: [{ name: 'A' }],
      verdicts: [verdict('changed', { memberId: 'm1', changes: [{ field: 'birthDate', from: '1980-01-01' }] })],
    })
    render(<CheckStep {...props} targets={['name', 'birthDate']} />)

    await user.click(await screen.findByRole('radio', { name: /^\d+\s*Changing/ }))
    expect(screen.queryByText(/already in the census of a vote in progress/)).not.toBeInTheDocument()
  })

  it('queues a row for Members with its reason and only the import actions', async () => {
    const user = userEvent.setup()
    const { callbacks } = setup({
      records: [{ name: 'Cy', surname: 'Queued', email: 'cy@x.org' }],
      verdicts: [verdict('review', { reason: 'nameMatch', memberId: 'm1' })],
    })

    expect(screen.getByText('A member you have has this name, but other details differ.')).toBeInTheDocument()
    expect(screen.getByText('You will review this in Members, after the import.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save the fix' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Import it without email' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Don’t import it' }))
    expect(callbacks.onOut).toHaveBeenCalledWith(0, true)
  })

  it('says add-only in its button', async () => {
    setup({
      records: [{ name: 'A' }, { name: 'B' }],
      verdicts: [verdict('new'), verdict('new')],
    })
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

  it('counts every labelled member in its button, new ones too', async () => {
    setup({
      records: [{ name: 'A' }, { name: 'B' }, { name: 'C', email: 'c@x.org' }],
      verdicts: [
        verdict('new'),
        verdict('new'),
        verdict('changed', { memberId: 'm1', changes: [{ field: 'email', from: 'x@x.org' }] }),
      ],
      labelledTotal: 2,
    })
    expect(await screen.findByRole('button', { name: 'Import 2 new members, update 1 and label 2' })).toBeEnabled()
  })

  it('says nothing about labels in its button when no member is labelled', async () => {
    setup({
      records: [{ name: 'A' }, { name: 'B' }, { name: 'C', email: 'c@x.org' }],
      verdicts: [
        verdict('new'),
        verdict('new'),
        verdict('changed', { memberId: 'm1', changes: [{ field: 'email', from: 'x@x.org' }] }),
      ],
    })
    expect(await screen.findByRole('button', { name: 'Import 2 new members and update 1' })).toBeEnabled()
  })

  it('makes the button unavailable and explains it when nothing is sent', async () => {
    setup({
      records: [{ name: 'A', email: 'a@x.org' }],
      verdicts: [verdict('unchanged', { memberId: 'm1' })],
    })
    const submit = await screen.findByRole('button', { name: 'Nothing to import' })
    expect(submit).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('alert')).toHaveTextContent('Every row is already the same, or not imported.')
  })

  it('lets the import send an unchanged row that carries a mobile or a password', async () => {
    const { callbacks } = setup({
      records: [{ name: 'A', email: 'a@x.org' }],
      verdicts: [verdict('unchanged', { memberId: 'm1', uncompared: ['phone'] })],
      uncomparedUnchanged: 1,
    })

    const submit = await screen.findByRole('button', { name: 'Import the phone number or password of 1 member' })
    expect(submit).toBeEnabled()
    expect(screen.queryByText('Every row is already the same, or not imported.')).not.toBeInTheDocument()
    await userEvent.setup().click(submit)
    expect(callbacks.onSubmit).toHaveBeenCalledTimes(1)
  })

  it('does not import while a row is still being checked', async () => {
    const user = userEvent.setup()
    const { callbacks } = setup({
      records: [{ name: 'A' }, { name: 'B' }],
      verdicts: [verdict('new')],
    })

    const submit = screen.getByRole('button', { name: 'Checking the file' })
    expect(submit).toHaveAttribute('aria-disabled', 'true')
    await user.click(submit)
    expect(callbacks.onSubmit).not.toHaveBeenCalled()
  })

  it('does not import on Enter in a field of the step', async () => {
    const user = userEvent.setup()
    const { callbacks } = setup({
      records: [{ name: 'A', email: 'a@x.org' }],
      verdicts: [verdict('new')],
      labelsBox: <input aria-label='Label name' />,
    })

    await user.type(screen.getByRole('textbox', { name: 'Label name' }), '{Enter}')
    expect(callbacks.onSubmit).not.toHaveBeenCalled()
  })

  it('does not import on Enter on a group tile', async () => {
    const user = userEvent.setup()
    const { callbacks } = setup({
      records: [{ name: 'A', email: 'a@x.org' }],
      verdicts: [verdict('new')],
    })

    screen.getByRole('radio', { name: /^\d+\s*To review/ }).focus()
    await user.keyboard('{Enter}')
    expect(callbacks.onSubmit).not.toHaveBeenCalled()
  })

  it('keeps a row imported without a value in To review when the tile is picked', async () => {
    const user = userEvent.setup()
    const records = [{ name: 'Ana', surname: 'Fix', email: 'bad' }]
    const verdicts = [verdict('new')]
    const answers: CheckAnswers = { keeps: {}, without: { 0: ['email'] }, out: new Set() }
    const { callbacks } = setup({ records, verdicts, answers })

    await user.click(screen.getByRole('radio', { name: /^\d+\s*To review/ }))
    expect(screen.getByText('Imported without email')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Look at it again' }))
    expect(callbacks.onWithout).toHaveBeenCalledWith(0, 'email', false)
  })

  it('shows no email, not the value the row was imported without, in New', async () => {
    setup({
      records: [{ name: 'Ana', surname: 'Fix', email: 'bad' }],
      verdicts: [verdict('new')],
      answers: { keeps: {}, without: { 0: ['email'] }, out: new Set() },
    })

    // No member of the file keeps an email, so the column is not shown at all
    expect(await screen.findByText('Ana')).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Email', hidden: true })).not.toBeInTheDocument()
    expect(screen.queryByText('bad')).not.toBeInTheDocument()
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
    expect(screen.getByText(/The phone numbers and passwords in the file will replace/)).toBeInTheDocument()
  })

  it('shows the rule of a file checked in parts', async () => {
    setup({ records: [{ name: 'A' }], verdicts: [verdict('new')], inParts: true })

    expect(await screen.findByText(/A file this long is checked in parts/)).toBeInTheDocument()
  })

  it('hides the rule of a file checked in parts when the file is checked at once', async () => {
    setup({ records: [{ name: 'A' }], verdicts: [verdict('new')] })

    expect(await screen.findByRole('radio', { name: /^\d+\s*New/ })).toBeInTheDocument()
    expect(screen.queryByText(/checked in parts/)).not.toBeInTheDocument()
  })

  it('hides the key and comparison rules when they do not apply', async () => {
    setup({
      records: [{ name: 'A' }],
      verdicts: [verdict('new')],
      memberTotal: 0,
    })

    expect(await screen.findByRole('radio', { name: /^\d+\s*New/ })).toBeInTheDocument()
    expect(screen.queryByText(/We can’t tell who you already have/)).not.toBeInTheDocument()
    expect(screen.queryByText(/The phone numbers and passwords/)).not.toBeInTheDocument()
    expect(screen.queryByText(/An empty cell never erases/)).not.toBeInTheDocument()
  })

  it('shows a progress bar and no tiles while the dry run is in flight', () => {
    setup({ records: [{ name: 'A' }], verdicts: [], checking: true })

    expect(screen.getByRole('progressbar')).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: /^\d+\s*New/ })).not.toBeInTheDocument()
  })

  it('shows a retryable error when the dry run fails', async () => {
    const user = userEvent.setup()
    const { callbacks } = setup({
      records: [{ name: 'A' }],
      verdicts: [],
      checkError: new Error('Network down'),
    })

    expect(screen.getByRole('alert')).toHaveTextContent('The file could not be checked.')
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(callbacks.onRetry).toHaveBeenCalledTimes(1)
  })
})
