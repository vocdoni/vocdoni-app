import userEvent from '@testing-library/user-event'
import { ApiError, ErrorCode } from '~components/Auth/api'
import { render, screen, waitFor } from '~src/test-utils'
import type { MemberLabel } from '~src/queries/labels'
import type { Member } from '~src/queries/members'
import { MemberLabels } from './MemberLabels'

const mocks = vi.hoisted(() => ({
  labels: [] as MemberLabel[],
  assign: vi.fn(),
  toast: vi.fn(),
  applyLabelChange: vi.fn(),
}))

vi.mock('../TableProvider', () => ({
  useTable: () => ({ applyLabelChange: mocks.applyLabelChange }),
}))

vi.mock('~src/queries/labels', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/labels')>()
  return {
    ...actual,
    useLabels: () => ({ data: { labels: mocks.labels, max: 10 } }),
    useAssignLabels: () => ({ mutateAsync: mocks.assign, isPending: false }),
  }
})

vi.mock('~components/Toast', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~components/Toast')>()),
  useToast: () => mocks.toast,
}))

const label = (id: string, name: string, membersCount: number): MemberLabel => ({
  id,
  name,
  membersCount,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
})

const member = (labels: string[]) => ({ id: 'm1', name: 'Ada', labels }) as Member

describe('MemberLabels', () => {
  beforeEach(() => {
    mocks.labels = [label('l1', 'Board', 1), label('l2', 'Volunteers', 0)]
    mocks.assign.mockReset().mockResolvedValue({ matched: 1, labels: [{ id: 'l2', added: 1, removed: 0 }] })
    mocks.toast.mockReset()
    mocks.applyLabelChange.mockReset()
  })

  it('shows the labels the member carries as ticked, with their count', () => {
    render(<MemberLabels member={member(['l1'])} />)

    expect(screen.getByText('Labels (1)')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Board' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Volunteers' })).not.toBeChecked()
  })

  it('saves a tick at once for this member, and offers to undo it', async () => {
    const user = userEvent.setup()
    render(<MemberLabels member={member(['l1'])} />)
    await user.click(screen.getByRole('checkbox', { name: 'Volunteers' }))

    await waitFor(() => expect(mocks.toast).toHaveBeenCalledTimes(1))
    expect(mocks.assign).toHaveBeenCalledWith({ add: ['l2'], memberIds: ['m1'] })
    expect(mocks.applyLabelChange).toHaveBeenCalledWith(['m1'], 'l2', true)
    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'You added "Volunteers" to 1 member.',
        action: expect.objectContaining({ label: 'Undo' }),
      })
    )
  })

  it('removes a label the member carries when it is unticked', async () => {
    const user = userEvent.setup()
    mocks.assign.mockResolvedValue({ matched: 1, labels: [{ id: 'l1', added: 0, removed: 1 }] })
    render(<MemberLabels member={member(['l1'])} />)
    await user.click(screen.getByRole('checkbox', { name: 'Board' }))

    await waitFor(() => expect(mocks.toast).toHaveBeenCalledTimes(1))
    expect(mocks.assign).toHaveBeenCalledWith({ remove: ['l1'], memberIds: ['m1'] })
  })

  it('explains a label deleted elsewhere instead of the raw backend message', async () => {
    const user = userEvent.setup()
    mocks.assign.mockRejectedValue(
      new ApiError(
        { error: 'invalid data provided: label not found', code: ErrorCode.InvalidData },
        new Response(null, { status: 400 })
      )
    )
    render(<MemberLabels member={member(['l1'])} />)
    await user.click(screen.getByRole('checkbox', { name: 'Volunteers' }))

    await waitFor(() => expect(mocks.toast).toHaveBeenCalledTimes(1))
    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({ description: 'This label no longer exists. It may have been deleted elsewhere.' })
    )
  })

  it('says the organization has no labels yet', () => {
    mocks.labels = []
    render(<MemberLabels member={member([])} />)

    expect(screen.getByText('You have no labels yet. Create one under Labels in the members list.')).toBeInTheDocument()
  })
})
