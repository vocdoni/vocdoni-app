import userEvent from '@testing-library/user-event'
import { ApiError } from '~components/Auth/api'
import type { ImportJob } from '~src/queries/members'
import { render, screen } from '~src/test-utils'
import { ImportProgress } from './ImportProgress'
import { useImportJob } from './useImportJob'

const job = vi.hoisted(() => ({
  data: undefined as ImportJob | undefined,
  isError: false,
  error: undefined as unknown,
  refetch: vi.fn(),
}))
const track = vi.hoisted(() => vi.fn())

vi.mock('~src/queries/members', () => ({
  useImportJobProgress: () => ({
    data: job.data,
    isError: job.isError,
    error: job.error,
    refetch: job.refetch,
    isFetching: false,
  }),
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

// The page reads the job once and hands it to the banner, as the members list does
const Page = ({ jobId, onDismiss }: { jobId: string | null; onDismiss: () => void }) => (
  <ImportProgress jobId={jobId} job={useImportJob(jobId)} onDismiss={onDismiss} />
)

describe('ImportProgress', () => {
  beforeEach(() => {
    job.data = undefined
    job.isError = false
    job.error = undefined
    job.refetch.mockReset().mockResolvedValue({})
    track.mockReset()
  })

  it('renders nothing without a job', () => {
    job.data = completed()
    render(<Page jobId={null} onDismiss={vi.fn()} />)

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
    render(<Page jobId='job-1' onDismiss={vi.fn()} />)

    expect(screen.getByText(/Importing your members/)).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Import progress' })).toHaveAttribute('aria-valuenow', '40')
  })

  it('says how many members were updated when none was added', () => {
    job.data = completed({ result: { progress: 100, added: 0, updated: 3, total: 3 } })
    render(<Page jobId='job-1' onDismiss={vi.fn()} />)

    expect(screen.getByText('Import finished: 3 members updated.')).toBeInTheDocument()
    expect(screen.queryByText(/added/)).not.toBeInTheDocument()
  })

  it('says only that the import finished when nothing was added or updated', () => {
    job.data = completed({ result: { progress: 100, added: 0, updated: 0, total: 3 } })
    render(<Page jobId='job-1' onDismiss={vi.fn()} />)

    expect(screen.getByText('Import finished.')).toBeInTheDocument()
  })

  it('shows the formatted count when the import completed', () => {
    job.data = completed({ result: { progress: 100, added: 1234, total: 1234 } })
    render(<Page jobId='job-1' onDismiss={vi.fn()} />)

    expect(screen.getByText('Import finished: 1,234 members added.')).toBeInTheDocument()
  })

  it('lists the row errors in a dialog when the import completed with problems', async () => {
    const user = userEvent.setup()
    job.data = completed({ errors: ['row 3: bad email', 'row 7: bad mobile'] })
    render(<Page jobId='job-1' onDismiss={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: 'See the 2 problems' }))

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText('row 3: bad email')).toBeInTheDocument()
    expect(screen.getByText('row 7: bad mobile')).toBeInTheDocument()
  })

  it('shows the failure text when the job failed', () => {
    job.data = { jobId: 'job-1', type: 'org_members', status: 'failed', errors: [] }
    render(<Page jobId='job-1' onDismiss={vi.fn()} />)

    expect(screen.getByText(/The import didn’t finish/)).toBeInTheDocument()
  })

  it('says it cannot tell how the import is going when a poll fails, and checks again on request', async () => {
    job.data = { jobId: 'job-1', type: 'org_members', status: 'pending', errors: [], result: { progress: 40 } }
    job.isError = true
    const user = userEvent.setup()
    render(<Page jobId='job-1' onDismiss={vi.fn()} />)

    expect(screen.getByText('We can’t tell how the import is going')).toBeInTheDocument()
    expect(screen.queryByText(/Importing your members/)).not.toBeInTheDocument()
    expect(screen.queryByText(/didn’t finish/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Check again' }))
    expect(job.refetch).toHaveBeenCalledTimes(1)
  })

  it('ends the banner when the job is not found, so its stored id goes', () => {
    job.data = { jobId: 'job-1', type: 'org_members', status: 'pending', errors: [] }
    job.isError = true
    job.error = new ApiError({ error: 'job not found' }, { status: 404 } as Response)
    const onDismiss = vi.fn()
    render(<Page jobId='job-1' onDismiss={onDismiss} />)

    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it('keeps the banner for another poll error', () => {
    job.data = { jobId: 'job-1', type: 'org_members', status: 'pending', errors: [] }
    job.isError = true
    job.error = new ApiError({ error: 'unavailable' }, { status: 503 } as Response)
    const onDismiss = vi.fn()
    render(<Page jobId='job-1' onDismiss={onDismiss} />)

    expect(onDismiss).not.toHaveBeenCalled()
    expect(screen.getByText('We can’t tell how the import is going')).toBeInTheDocument()
  })

  it('calls onDismiss when the close button is clicked', async () => {
    const user = userEvent.setup()
    const onDismiss = vi.fn()
    job.data = completed()
    render(<Page jobId='job-1' onDismiss={onDismiss} />)

    await user.click(screen.getByRole('button', { name: 'Dismiss' }))

    expect(onDismiss).toHaveBeenCalledTimes(1)
  })
})
