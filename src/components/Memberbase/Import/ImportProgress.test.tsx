import userEvent from '@testing-library/user-event'
import type { ImportJob } from '~src/queries/members'
import { render, screen } from '~src/test-utils'
import { ImportProgress } from './ImportProgress'

const job = vi.hoisted(() => ({ data: undefined as ImportJob | undefined }))
const track = vi.hoisted(() => vi.fn())

vi.mock('~src/queries/members', () => ({
  useImportJobProgress: () => ({ data: job.data, isError: false }),
  useInvalidateMembers: () => vi.fn(),
}))

vi.mock('~utils/analytics', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~utils/analytics')>()),
  trackAnalyticsEvent: track,
}))

const completed = (overrides: Partial<ImportJob> = {}): ImportJob => ({
  jobId: 'job-1',
  type: 'org_members',
  status: 'completed',
  errors: [],
  result: { progress: 100, added: 5, total: 5 },
  ...overrides,
})

describe('ImportProgress', () => {
  beforeEach(() => {
    job.data = undefined
    track.mockReset()
  })

  it('renders nothing without a job', () => {
    job.data = completed()
    render(<ImportProgress jobId={null} onDismiss={vi.fn()} />)

    expect(screen.queryByText(/Import finished/)).not.toBeInTheDocument()
  })

  it('shows the running text and the progress bar while the job is pending', () => {
    job.data = {
      jobId: 'job-1',
      type: 'org_members',
      status: 'pending',
      errors: [],
      result: { progress: 40, added: 0, total: 5 },
    }
    render(<ImportProgress jobId='job-1' onDismiss={vi.fn()} />)

    expect(screen.getByText(/Importing your members/)).toBeInTheDocument()
    expect(screen.getByLabelText('Import progress')).toBeInTheDocument()
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40')
  })

  it('shows the formatted count when the import completed', () => {
    job.data = completed({ result: { progress: 100, added: 1234, total: 1234 } })
    render(<ImportProgress jobId='job-1' onDismiss={vi.fn()} />)

    expect(screen.getByText('Import finished: 1,234 members added.')).toBeInTheDocument()
  })

  it('lists the row errors in a dialog when the import completed with problems', async () => {
    const user = userEvent.setup()
    job.data = completed({ errors: ['row 3: bad email', 'row 7: bad mobile'] })
    render(<ImportProgress jobId='job-1' onDismiss={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: 'See the 2 problems' }))

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText('row 3: bad email')).toBeInTheDocument()
    expect(screen.getByText('row 7: bad mobile')).toBeInTheDocument()
  })

  it('shows the failure text when the job failed', () => {
    job.data = { jobId: 'job-1', type: 'org_members', status: 'failed', errors: [] }
    render(<ImportProgress jobId='job-1' onDismiss={vi.fn()} />)

    expect(screen.getByText(/The import didn’t finish/)).toBeInTheDocument()
  })

  it('calls onDismiss when the close button is clicked', async () => {
    const user = userEvent.setup()
    const onDismiss = vi.fn()
    job.data = completed()
    render(<ImportProgress jobId='job-1' onDismiss={onDismiss} />)

    await user.click(screen.getByRole('button', { name: 'Dismiss' }))

    expect(onDismiss).toHaveBeenCalledTimes(1)
  })
})
