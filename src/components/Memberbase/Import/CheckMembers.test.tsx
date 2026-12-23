import type { Table as FileTable } from '~components/Spreadsheet/readTable'
import type { MemberCheckRow } from '~queries/member-imports'
import { render, screen } from '~src/test-utils'
import type { CheckRow } from './checkPlan'
import { ChangedMembers, NewMembers } from './CheckMembers'
import type { MemberRecord } from './detectIssues'
import { previewFields } from './previewColumns'

const labelOf = (field: string) =>
  ({ name: 'First name', surname: 'Last name', email: 'Email', phone: 'Phone', birthDate: 'Birth Date' })[field] ??
  field

const tableOf = (records: MemberRecord[], header: string[]): FileTable => ({
  fileName: 'members.csv',
  header,
  rows: records.map((record) => header.map((column) => record[column as keyof MemberRecord] ?? '')),
  rowNumbers: records.map((_, index) => index + 2),
  headerRowNumber: 1,
  autoHeaderRowNumber: 1,
  grid: [],
  gridFirstRowNumber: 1,
  fixes: [],
})

const newRows = (records: MemberRecord[]): CheckRow[] => records.map((_, row) => ({ row, verdict: { status: 'new' } }))

const changedRow = (verdict: MemberCheckRow): CheckRow => ({ row: 0, verdict })

describe('NewMembers', () => {
  it('leaves out the phone column when no member of the file has a mobile', () => {
    const records: MemberRecord[] = [{ name: 'Ada', surname: 'Puig', email: 'ada@x.org' }]
    const table = tableOf(records, ['name', 'surname', 'email'])

    render(
      <NewMembers
        table={table}
        records={records}
        fields={previewFields(records)}
        rows={newRows(records)}
        title='New'
        labelOf={labelOf}
        targets={['name', 'surname', 'email']}
      />
    )

    expect(screen.queryByRole('columnheader', { name: 'Phone', hidden: true })).not.toBeInTheDocument()
    expect(screen.queryByText('No mobile')).not.toBeInTheDocument()
  })

  it('shows the member number of the member, not the row of the file', () => {
    const records: MemberRecord[] = [{ memberNumber: '0412', name: 'Ada', surname: 'Puig' }]
    const table = tableOf(records, ['memberNumber', 'name', 'surname'])

    render(
      <NewMembers
        table={table}
        records={records}
        fields={previewFields(records)}
        rows={newRows(records)}
        title='New'
        labelOf={labelOf}
        targets={['memberNumber', 'name', 'surname']}
      />
    )

    expect(screen.getByRole('cell', { name: '0412' })).toBeInTheDocument()
    expect(screen.queryByRole('cell', { name: '2' })).not.toBeInTheDocument()
  })

  it('titles the name as first name and last name, never as member', () => {
    const records: MemberRecord[] = [{ name: 'Ada', surname: 'Puig' }]
    const table = tableOf(records, ['name', 'surname'])

    render(
      <NewMembers
        table={table}
        records={records}
        fields={previewFields(records)}
        rows={newRows(records)}
        title='New'
        labelOf={labelOf}
        targets={['name', 'surname']}
      />
    )

    expect(screen.getByRole('columnheader', { name: 'First name', hidden: true })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Last name', hidden: true })).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Member', hidden: true })).not.toBeInTheDocument()
  })
})

describe('ChangedMembers', () => {
  it('titles the name as name and surname when the file brings both', () => {
    const records: MemberRecord[] = [{ name: 'Ada', surname: 'Puig', email: 'ada@x.org' }]
    const table = tableOf(records, ['name', 'surname', 'email'])

    render(
      <ChangedMembers
        table={table}
        records={records}
        fields={previewFields(records)}
        rows={[changedRow({ status: 'changed', changes: [{ field: 'email', from: 'old@x.org' }] })]}
        title='Changed'
        labelOf={labelOf}
        targets={['name', 'surname', 'email']}
      />
    )

    expect(screen.getByRole('columnheader', { name: 'Name and surname', hidden: true })).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Member', hidden: true })).not.toBeInTheDocument()
  })

  it('shows a value that cannot be compared before importing, beside the changes', () => {
    const records: MemberRecord[] = [{ name: 'Ada', email: 'ada@x.org', phone: '600111222' }]
    const table = tableOf(records, ['name', 'email', 'phone'])

    render(
      <ChangedMembers
        table={table}
        records={records}
        fields={previewFields(records)}
        rows={[
          changedRow({
            status: 'changed',
            changes: [{ field: 'email', from: 'old@x.org' }],
            uncompared: ['phone'],
          }),
        ]}
        title='Changed'
        labelOf={labelOf}
        targets={['name', 'email', 'phone']}
      />
    )

    expect(screen.getByText('Phone')).toBeInTheDocument()
    expect(screen.getByText('Can’t be compared before importing')).toBeInTheDocument()
  })

  it('leaves the name column out when the file has no name', () => {
    const records: MemberRecord[] = [{ email: 'ada@x.org' }]
    const table = tableOf(records, ['email'])

    render(
      <ChangedMembers
        table={table}
        records={records}
        fields={previewFields(records)}
        rows={[changedRow({ status: 'changed', changes: [{ field: 'email', from: 'old@x.org' }] })]}
        title='Changed'
        labelOf={labelOf}
        targets={['email']}
      />
    )

    expect(screen.queryByRole('columnheader', { name: 'Name and surname', hidden: true })).not.toBeInTheDocument()
    expect(screen.queryByText('No name')).not.toBeInTheDocument()
  })

  it('says a detail changes when the only change cannot be shown', () => {
    const records: MemberRecord[] = [{ name: 'Ada' }]
    const table = tableOf(records, ['name'])

    render(
      <ChangedMembers
        table={table}
        records={records}
        fields={previewFields(records)}
        rows={[changedRow({ status: 'changed', changes: [{ field: 'password', from: 'old' }] })]}
        title='Changed'
        labelOf={labelOf}
        targets={['name']}
      />
    )

    expect(screen.getByText('A detail that is not shown here changes.')).toBeInTheDocument()
  })
})
