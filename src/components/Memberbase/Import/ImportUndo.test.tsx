import userEvent from '@testing-library/user-event'
import type { ImportRecord } from '~queries/member-imports'
import { render, screen, TestMemoryRouter, within } from '~src/test-utils'
import { ImportUndo, ImportViewUndo } from './ImportUndo'
import type { RevertState } from './useRevertJob'

const mocks = vi.hoisted(() => ({
  record: { data: undefined as ImportRecord | undefined },
  undo: { state: { status: 'idle' } as RevertState, start: vi.fn() },
  toast: vi.fn(),
  names: {} as Record<string, string>,
}))

vi.mock('~queries/members', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~queries/members')>()),
  useCachedMemberNames: (ids: string[]) =>
    new Map(ids.filter((id) => mocks.names[id]).map((id) => [id, mocks.names[id]])),
}))

vi.mock('~components/Toast', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~components/Toast')>()),
  useToast: () => mocks.toast,
}))

vi.mock('~queries/member-imports', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~queries/member-imports')>()),
  useImportRecord: () => mocks.record,
}))

vi.mock('./useRevertJob', () => ({ useRevertJob: () => mocks.undo }))

vi.mock('~queries/labels', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~queries/labels')>()),
  useLabels: () => ({ data: { labels: [], max: 10 } }),
}))

const DAY_MS = 24 * 60 * 60 * 1000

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
  revertibleUntil: new Date(Date.now() + DAY_MS).toISOString(),
  revertedAt: null,
  revertJobId: null,
  ...overrides,
})

const undoLine = () => screen.queryByRole('button', { name: 'Undo this import' })

describe('ImportUndo', () => {
  beforeEach(() => {
    mocks.undo.state = { status: 'idle' }
    mocks.undo.start.mockReset()
  })

  it('says an undo past its retry deadline can no longer be sent, with no retry and no reload advice', () => {
    mocks.undo.state = { status: 'expired' }
    render(
      <TestMemoryRouter initialEntries={['/']}>
        <ImportUndo record={record({ status: 'revertFailed' })} undo={mocks.undo} hadLabels={false} />
      </TestMemoryRouter>
    )

    expect(screen.getByText(/It can no longer be undone: the time to try again has passed\./)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
    expect(screen.queryByText(/Reload the page/)).toBeNull()
  })

  it('offers the undo while the window is open, and confirms it before starting', async () => {
    const user = userEvent.setup()
    render(<ImportUndo record={record()} undo={mocks.undo} hadLabels={false} />)

    expect(screen.getByText(/Wrong file\? You can undo it until/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Undo this import' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Yes, undo it' }))

    expect(mocks.undo.start).toHaveBeenCalledTimes(1)
  })

  it('says the window closes at the end of a header, and opens the dialog from its button', async () => {
    const user = userEvent.setup()
    render(<ImportUndo record={record()} undo={mocks.undo} hadLabels={false} layout='header' />)

    expect(screen.getByText(/^It can be undone until/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Undo this import' }))

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })

  it('offers no undo once the window has passed', () => {
    render(
      <ImportUndo
        record={record({ revertibleUntil: new Date(Date.now() - DAY_MS).toISOString() })}
        undo={mocks.undo}
        hadLabels={false}
      />
    )
    expect(undoLine()).not.toBeInTheDocument()
  })

  it('offers no undo for an import that is not completed', () => {
    render(<ImportUndo record={record({ status: 'reverted' })} undo={mocks.undo} hadLabels={false} />)
    expect(undoLine()).not.toBeInTheDocument()
  })

  it('offers no undo once a refusal says the import cannot be undone', () => {
    mocks.undo.state = { status: 'refused', refusal: { kind: 'pastWindow' } }
    render(<ImportUndo record={record()} undo={mocks.undo} hadLabels={false} />)
    expect(undoLine()).not.toBeInTheDocument()
  })
})

describe('ImportViewUndo', () => {
  beforeEach(() => {
    mocks.names = {}
    mocks.record.data = record()
    mocks.undo.state = { status: 'idle' }
    mocks.toast.mockReset()
  })

  it('says the undo left members as they are, by name when they are all known', () => {
    mocks.names = { m1: 'Ada Lovelace', m2: 'Grace Hopper' }
    mocks.undo.state = { status: 'done', removed: 2, keptMembers: ['m1', 'm2'] }
    render(<ImportViewUndo importId='imp1' onDone={vi.fn()} />)

    const toast = mocks.toast.mock.calls[0][0]
    expect(toast).toMatchObject({ title: 'Import undone, except for some members.', type: 'warning' })
    render(<>{toast.description}</>)
    expect(screen.getByText(/Ada Lovelace/).closest('.ph-no-capture')).not.toBeNull()
  })

  it('says how many members the undo left as they are when their names are not known', () => {
    mocks.undo.state = { status: 'done', removed: 2, keptMembers: ['m1', 'm2'] }
    render(<ImportViewUndo importId='imp1' onDone={vi.fn()} />)

    const toast = mocks.toast.mock.calls[0][0]
    expect(toast).toMatchObject({ title: 'Import undone, except for some members.', type: 'warning' })
    render(<>{toast.description}</>)
    expect(screen.getByText(/2 members were left as they are/)).toBeInTheDocument()
  })

  it('offers the undo on the members list of an import', () => {
    render(<ImportViewUndo importId='imp1' onDone={vi.fn()} />)
    expect(undoLine()).toBeInTheDocument()
  })

  it('warns about labels when a matched member may have gained one from a labels column', async () => {
    const user = userEvent.setup()
    mocks.record.data = record({ labels: [], updated: 1, unchanged: 0 })
    render(<ImportViewUndo importId='imp1' onDone={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'Undo this import' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('The labels this import added are taken off those members.')).toBeInTheDocument()
  })

  it('does not warn about labels when no member was matched', async () => {
    const user = userEvent.setup()
    mocks.record.data = record({ labels: [], updated: 0, unchanged: 0 })
    render(<ImportViewUndo importId='imp1' onDone={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'Undo this import' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).queryByText(/taken off those members/)).not.toBeInTheDocument()
  })

  it('renders nothing once the window has passed', () => {
    mocks.record.data = record({ revertibleUntil: new Date(Date.now() - DAY_MS).toISOString() })
    render(<ImportViewUndo importId='imp1' onDone={vi.fn()} />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('keeps the dialog of a pending undo once the record reads it as running', async () => {
    mocks.undo.state = { status: 'pending' }
    const { rerender } = render(<ImportViewUndo importId='imp1' onDone={vi.fn()} />)
    expect(await screen.findByRole('dialog')).toBeInTheDocument()

    mocks.record.data = record({ status: 'reverting' })
    rerender(<ImportViewUndo importId='imp1' onDone={vi.fn()} />)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.queryByText(/Wrong file\?/)).not.toBeInTheDocument()
  })

  it('neither tells nor leaves when the import was already reverted on arrival', () => {
    const onDone = vi.fn()
    mocks.record.data = record({ status: 'reverted' })
    render(<ImportViewUndo importId='imp1' onDone={onDone} />)

    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(mocks.toast).not.toHaveBeenCalled()
    expect(onDone).not.toHaveBeenCalled()
  })

  it('leaves the import view once the undo is done, once', () => {
    const onDone = vi.fn()
    const { rerender } = render(<ImportViewUndo importId='imp1' onDone={onDone} />)
    expect(onDone).not.toHaveBeenCalled()

    mocks.undo.state = { status: 'done' }
    rerender(<ImportViewUndo importId='imp1' onDone={onDone} />)
    rerender(<ImportViewUndo importId='imp1' onDone={onDone} />)
    expect(onDone).toHaveBeenCalledTimes(1)
    expect(mocks.toast).toHaveBeenCalledTimes(1)
  })
})
