import userEvent from '@testing-library/user-event'
import type { ImportRecord, RevertRefusal } from '~queries/member-imports'
import { render, screen } from '~src/test-utils'
import { RevertRefusalMessage, RevertUnconfirmedMessage, UndoImportDialog } from './UndoImportDialog'

const labelsState = vi.hoisted(() => ({ labels: [] as { id: string; name: string }[] }))

vi.mock('~queries/labels', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~queries/labels')>()),
  useLabels: () => ({ data: { labels: labelsState.labels, max: 10 } }),
}))

const record = (overrides: Partial<ImportRecord> = {}): ImportRecord => ({
  id: 'imp1',
  jobId: 'job1',
  status: 'completed',
  source: { name: 'members.csv' },
  labels: [],
  total: 5,
  added: 2,
  updated: 1,
  unchanged: 1,
  review: 0,
  createdAt: '2026-12-18T10:32:00.000Z',
  completedAt: '2026-12-18T10:33:00.000Z',
  revertibleUntil: '2026-12-19T10:33:00.000Z',
  revertedAt: null,
  revertJobId: null,
  ...overrides,
})

const dialog = (props: Partial<Parameters<typeof UndoImportDialog>[0]> = {}) =>
  render(
    <UndoImportDialog
      open
      record={record()}
      hadLabels={false}
      onOpenChange={vi.fn()}
      onConfirm={vi.fn()}
      pending={false}
      {...props}
    />
  )

describe('UndoImportDialog', () => {
  beforeEach(() => {
    labelsState.labels = []
  })

  it('dates an import without a file name', () => {
    dialog({ record: record({ source: undefined }) })

    expect(screen.getByText(/^Imported on /)).toBeInTheDocument()
  })

  it('titles the undo with the import date, and names the file', () => {
    dialog()

    expect(screen.getByText('Undo the import of December 18?')).toBeInTheDocument()
    expect(screen.getByText(/members\.csv/)).toBeInTheDocument()
  })

  it('states what the undo does, with its figures, without promising labels are deleted', () => {
    dialog({ record: record({ labels: ['label-1'], review: 8 }), hadLabels: true })

    expect(screen.getByText('The 2 new members leave your list.')).toBeInTheDocument()
    expect(screen.getByText('The member that changed goes back to how it was.')).toBeInTheDocument()
    expect(screen.getByText('The labels this import added are taken off those members.')).toBeInTheDocument()
    expect(screen.getByText('The 8 members to review are dropped.')).toBeInTheDocument()
    expect(screen.getByText('Rows you already answered in “To review” stay as they are.')).toBeInTheDocument()
    expect(screen.getByText(/the undo is refused and nothing changes/)).toBeInTheDocument()
    expect(screen.queryByText(/deleted/i)).not.toBeInTheDocument()
  })

  it('names the labels the import put on members, once they are loaded', () => {
    labelsState.labels = [{ id: 'label-1', name: 'Board' }]
    dialog({ record: record({ labels: ['label-1'] }), hadLabels: true })

    expect(screen.getByText('The label “Board” is taken off those members.')).toBeInTheDocument()
    expect(screen.queryByText('The labels this import added are taken off those members.')).not.toBeInTheDocument()
  })

  it('says the labels are taken off when they came from a column, not from the request', () => {
    dialog({ record: record({ labels: [] }), hadLabels: true })
    expect(screen.getByText('The labels this import added are taken off those members.')).toBeInTheDocument()
  })

  it('says rows answered in To review stay only when the import queued rows', () => {
    dialog({ record: record({ review: 0 }) })
    expect(screen.queryByText(/stay as they are/)).not.toBeInTheDocument()
  })

  it('leaves out the effects that do not apply to the import', () => {
    dialog({ record: record({ added: 0, updated: 0, labels: [], review: 0 }) })
    expect(screen.queryByText(/stay as they are/)).not.toBeInTheDocument()

    expect(screen.queryByText(/is removed\./)).not.toBeInTheDocument()
    expect(screen.queryByText(/get back the data/)).not.toBeInTheDocument()
    expect(screen.queryByText(/taken off those members/)).not.toBeInTheDocument()
    expect(screen.queryByText(/to review are dropped/)).not.toBeInTheDocument()
  })

  it('confirms the undo', async () => {
    const onConfirm = vi.fn()
    dialog({ onConfirm })

    await userEvent.click(screen.getByRole('button', { name: 'Yes, undo it' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })

  it('leaves the import as it is when cancelled', async () => {
    const onOpenChange = vi.fn()
    dialog({ onOpenChange })

    await userEvent.click(screen.getByRole('button', { name: 'No, leave it as it is' }))
    expect(onOpenChange).toHaveBeenCalledWith(expect.objectContaining({ open: false }))
  })

  it('disables cancel while the undo runs', () => {
    dialog({ pending: true })
    expect(screen.getByRole('button', { name: 'No, leave it as it is' })).toBeDisabled()
  })
})

describe('RevertRefusalMessage', () => {
  it.each<[RevertRefusal, string]>([
    [{ kind: 'notRevertible' }, 'This import can no longer be undone.'],
    [{ kind: 'pastWindow' }, 'The time to undo this import has passed.'],
    [{ kind: 'memberEdited', memberIds: ['m1'] }, 'One member was edited since this import.'],
    [{ kind: 'memberEdited', memberIds: ['m1', 'm2', 'm3'] }, '3 members were edited since this import.'],
    [{ kind: 'memberEdited', memberIds: [] }, 'A member was edited since this import.'],
    [{ kind: 'signedFor' }, 'A member this import added already has their ballot in a vote in progress.'],
    [{ kind: 'busy' }, 'Members are being updated right now. Try again in a few minutes.'],
  ])('explains the refusal %j', (refusal, message) => {
    render(<RevertRefusalMessage refusal={refusal} />)
    expect(screen.getByText(message)).toBeInTheDocument()
  })
})

describe('RevertUnconfirmedMessage', () => {
  it('says the undo could not be confirmed, without claiming either outcome', () => {
    render(<RevertUnconfirmedMessage />)
    expect(
      screen.getByText('We could not confirm whether this import was undone. Reload the page to see its current state.')
    ).toBeInTheDocument()
  })
})
