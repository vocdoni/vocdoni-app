import { JobFailedError } from '@vocdoni/api-client'
import type { VotingProcessResponse } from '@vocdoni/api-types'
import { format } from 'date-fns'
import { ApiError } from '~components/Auth/api'
import { toRfc3339Seconds } from '~utils/end-date-extension'
import { act, fireEvent, renderWithProviders, screen, waitFor } from '~src/test-utils'
import { setReactProvidersMock } from '~src/test-utils-react-providers-mock'
import { useProcessEndDateChange } from '~queries/process-end-date-change'
import { ExtendEndDateDialog } from './ExtendEndDateDialog'

const client = {
  elections: { get: vi.fn() },
  jobs: { waitFor: vi.fn() },
}
const bearedFetch = vi.fn()
const toast = vi.fn()
// Noon, so the 90-day limit falls mid-day (DST shifts it by an hour at most) and the time-only test never straddles it.
const NOW = new Date(new Date().setHours(12, 0, 0, 0))
// The clock the dialog reads: a test moves it, and it is back at NOW afterwards.
const clock = vi.hoisted(() => ({ now: new Date(new Date().setHours(12, 0, 0, 0)) }))

vi.mock('@vocdoni/react-components', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vocdoni/react-components')>()
  const { getReactProvidersMock } = await import('~src/test-utils-react-providers-mock')
  return { ...actual, ...getReactProvidersMock() }
})
vi.mock('~src/providers/ApiClientProvider', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~src/providers/ApiClientProvider')>()),
  useApiClient: () => ({ client }),
}))
vi.mock('~components/Auth/useAuth', () => ({ useAuth: () => ({ bearedFetch }) }))
vi.mock('~components/Toast', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~components/Toast')>()),
  useToast: () => toast,
}))
vi.mock('./ActionsContext', () => ({ useActions: () => ({ now: clock.now }) }))

const DAY = 24 * 60 * 60_000
// Started a day ago and due in two days: the new end may fall between the next five minutes and 89 days from now.
const start = new Date(NOW.getTime() - DAY)
const end = new Date(NOW.getTime() + 2 * DAY)
// The earliest valid end: five minutes after the current one, which is what the form starts from.
const earliest = new Date(end.getTime() + 5 * 60_000)
const vote = {
  id: 'p1',
  orgAddress: '0xorg',
  published: true,
  title: { default: 'A vote' },
  startDate: start.toISOString(),
  endDate: end.toISOString(),
  questions: [
    { id: 'q1', title: { default: 'One' }, status: 'ONGOING', upstreamId: 'chain-1' },
    { id: 'q2', title: { default: 'Two' }, status: 'ONGOING', upstreamId: 'chain-2' },
  ],
} as unknown as VotingProcessResponse

const DATE = 'New end date and time'
const TIME = 'New end time'
const SAVE = 'Save the new end date'
const RAW = 'raw backend text'
const TOO_LONG = 'The vote can run for 90 days from its start at most.'
// The vote as the page reads it: a test moves its end to show the dialog picks it up on reopening.
let shown = vote

const refusal = (message: string, status = 400, code = 40037) =>
  new ApiError({ error: message, code }, { status } as Response)

/** The new end `days` days after the current one, at a local time of day. */
const later = (days: number, time: string) => {
  const date = new Date(end.getTime() + days * DAY)
  const [hours, minutes] = time.split(':').map(Number)
  date.setHours(hours, minutes, 0, 0)
  return date
}

const typeEnd = (date: Date) => {
  fireEvent.change(screen.getByLabelText(DATE), { target: { value: format(date, 'yyyy-MM-dd') } })
  fireEvent.change(screen.getByLabelText(TIME), { target: { value: format(date, 'HH:mm') } })
}

/** Owns the change as the vote menu does, so a failure outlives the dialog's open state. */
const DialogWithChange = ({ open, onClose }: { open: boolean; onClose: () => void }) => {
  const endDateChange = useProcessEndDateChange('p1', open)
  return <ExtendEndDateDialog open={open} onClose={onClose} endDateChange={endDateChange} />
}

const show = (open = true, onClose = vi.fn()) => {
  setReactProvidersMock({
    useElection: () => ({ election: shown, status: 'ONGOING', results: null, loading: {}, errors: {} }),
  })
  return { onClose, ...renderWithProviders(<DialogWithChange open={open} onClose={onClose} />) }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  bearedFetch.mockResolvedValue({ jobId: 'job-1' })
  client.jobs.waitFor.mockResolvedValue({ status: 'completed' })
  client.elections.get.mockResolvedValue(vote)
  shown = vote
})

describe('ExtendEndDateDialog', () => {
  it('prefills the new end with the earliest valid one, and says what range is allowed', () => {
    show()

    expect(screen.getByLabelText(DATE)).toHaveValue(format(earliest, 'yyyy-MM-dd'))
    expect(screen.getByLabelText(TIME)).toHaveValue(format(earliest, 'HH:mm'))
    expect(screen.getByText(/Between .+ and .+/)).toBeInTheDocument()
  })

  it('saves the prefilled earliest end as it is, without editing it', async () => {
    show()

    fireEvent.click(screen.getByRole('button', { name: SAVE }))

    await waitFor(() => expect(bearedFetch).toHaveBeenCalled())
    expect(bearedFetch).toHaveBeenCalledWith('processes/p1/endDate', {
      method: 'PUT',
      body: { endDate: toRfc3339Seconds(earliest) },
    })
  })

  it('refuses an end less than five minutes after the current one, on the field', async () => {
    show()

    typeEnd(end)
    fireEvent.click(screen.getByRole('button', { name: SAVE }))

    expect(await screen.findByText('The new end must be at least 5 minutes after the current one.')).toBeInTheDocument()
    expect(bearedFetch).not.toHaveBeenCalled()
  })

  it('refuses an end past ninety days from the start, on the field', async () => {
    show()

    typeEnd(later(90, '12:00'))
    fireEvent.click(screen.getByRole('button', { name: SAVE }))

    expect(await screen.findByText('The vote can run for 90 days from its start at most.')).toBeInTheDocument()
    expect(bearedFetch).not.toHaveBeenCalled()
  })

  it('sends the chosen instant as whole-second RFC 3339, then waits, re-reads and closes', async () => {
    const { onClose } = show()
    const chosen = later(1, '12:00')

    typeEnd(chosen)
    fireEvent.click(screen.getByRole('button', { name: SAVE }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(bearedFetch).toHaveBeenCalledWith('processes/p1/endDate', {
      method: 'PUT',
      body: { endDate: chosen.toISOString().replace('.000Z', 'Z') },
    })
    expect(client.elections.get).toHaveBeenCalledWith('p1')
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'The end date was extended',
        description: 'For “A vote”',
        type: 'success',
        duration: 7000,
        closable: true,
      })
    )
  })

  it('lists the question that failed by its number, then sends the same end again on "Try again"', async () => {
    bearedFetch.mockResolvedValue({ jobId: 'job-1' })
    client.jobs.waitFor
      .mockRejectedValueOnce(
        new JobFailedError({
          jobId: 'job-1',
          status: 'failed',
          type: 'set_process_end_date',
          result: {
            questions: [
              { questionId: 'q1', status: 'completed' },
              { questionId: 'q2', status: 'failed', error: RAW },
            ],
          },
        } as never)
      )
      .mockResolvedValueOnce({ status: 'completed' })
    const { onClose } = show()
    const chosen = later(1, '12:00')

    typeEnd(chosen)
    fireEvent.click(screen.getByRole('button', { name: SAVE }))

    expect(await screen.findByText('Question 2 could not be extended. Try again to finish it.')).toBeInTheDocument()
    expect(screen.queryByText(RAW)).toBeNull()
    expect(screen.getByLabelText(DATE)).toHaveAttribute('readonly')
    expect(screen.getByLabelText(TIME)).toHaveAttribute('readonly')

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    const sent = bearedFetch.mock.calls.map(([, init]) => init.body.endDate)
    expect(sent).toEqual([chosen.toISOString().replace('.000Z', 'Z'), chosen.toISOString().replace('.000Z', 'Z')])
  })

  it('shows a refused closing window in an alert and keeps the date editable', async () => {
    bearedFetch.mockRejectedValueOnce(refusal('the vote is too close to its end to be extended safely'))
    show()

    typeEnd(later(1, '12:00'))
    fireEvent.click(screen.getByRole('button', { name: SAVE }))

    expect(await screen.findByText('The vote is too close to its end to be extended safely.')).toBeInTheDocument()
    expect(screen.getByLabelText(DATE)).not.toHaveAttribute('readonly')
    expect(screen.getByRole('button', { name: SAVE })).toBeInTheDocument()
    expect(toast).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }))
  })

  it('keeps a busy failure, with its date to resend, when it is closed and opened again', async () => {
    bearedFetch.mockRejectedValueOnce(refusal(RAW, 503, 50301))
    const { rerender, onClose } = show()

    typeEnd(later(1, '12:00'))
    fireEvent.click(screen.getByRole('button', { name: SAVE }))
    expect(await screen.findByText('Another change is under way. Try again in a few seconds.')).toBeInTheDocument()

    rerender(<DialogWithChange open={false} onClose={onClose} />)
    rerender(<DialogWithChange open onClose={onClose} />)

    expect(screen.getByText('Another change is under way. Try again in a few seconds.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('lets the organiser leave retry mode to choose another date', async () => {
    bearedFetch.mockRejectedValueOnce(refusal(RAW, 503, 50301))
    show()

    typeEnd(later(1, '12:00'))
    fireEvent.click(screen.getByRole('button', { name: SAVE }))
    expect(await screen.findByText('Another change is under way. Try again in a few seconds.')).toBeInTheDocument()
    expect(screen.getByLabelText(DATE)).toHaveAttribute('readonly')

    fireEvent.click(screen.getByRole('button', { name: 'Choose another date' }))

    await waitFor(() => expect(screen.getByLabelText(DATE)).not.toHaveAttribute('readonly'))
    expect(screen.getByRole('button', { name: SAVE })).toBeInTheDocument()
  })

  it('keeps the date editable when the backend refused it after the job started', async () => {
    bearedFetch.mockResolvedValue({ jobId: 'job-1' })
    client.jobs.waitFor.mockRejectedValueOnce(
      new JobFailedError({
        jobId: 'job-1',
        status: 'failed',
        errors: ['question q1 already ends at 2027-01-01T00:00:00Z, after the new end date; nothing was changed'],
      } as never)
    )
    show()

    typeEnd(later(1, '12:00'))
    fireEvent.click(screen.getByRole('button', { name: SAVE }))

    expect(
      await screen.findByText('The end date could not be changed. Choose another end and try again.')
    ).toBeInTheDocument()
    expect(screen.getByLabelText(DATE)).not.toHaveAttribute('readonly')
  })

  it('sends the date the backend asks for on "Try again", though the client would refuse that date', async () => {
    const finish = toRfc3339Seconds(new Date(NOW.getTime() + 2 * 60_000))
    bearedFetch.mockRejectedValueOnce(
      refusal(
        'invalid data provided: the process ends at 2026-12-11T10:00:00Z, less than 7 minutes from now; it is too close ' +
          `to its end to be extended safely: a previous extension is unfinished: send endDate ${finish} to finish it`
      )
    )
    const { onClose } = show()

    typeEnd(later(1, '12:00'))
    fireEvent.click(screen.getByRole('button', { name: SAVE }))

    expect(await screen.findByText('An earlier change did not finish. Try again to finish it.')).toBeInTheDocument()
    expect(screen.getByLabelText(DATE)).toHaveValue(format(new Date(finish), 'yyyy-MM-dd'))
    expect(screen.getByLabelText(TIME)).toHaveValue(format(new Date(finish), 'HH:mm'))

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(bearedFetch).toHaveBeenLastCalledWith('processes/p1/endDate', { method: 'PUT', body: { endDate: finish } })
  })

  it('keeps "Try again" after a retry fails unknown, and resends the same date once the window closes', async () => {
    const finish = toRfc3339Seconds(new Date(NOW.getTime() + 2 * 60_000))
    bearedFetch
      .mockRejectedValueOnce(
        refusal(`invalid data provided: a previous extension is unfinished: send endDate ${finish} to finish it`)
      )
      .mockRejectedValueOnce(refusal(RAW, 500, 50000))
    const { onClose, rerender } = show()

    typeEnd(later(1, '12:00'))
    fireEvent.click(screen.getByRole('button', { name: SAVE }))
    expect(await screen.findByText('An earlier change did not finish. Try again to finish it.')).toBeInTheDocument()

    // The window closes before the retry: a Save of any date would now be refused by the timing check.
    shown = { ...vote, endDate: new Date(NOW.getTime() + 3 * 60_000).toISOString() } as VotingProcessResponse
    rerender(<DialogWithChange open onClose={onClose} />)
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))

    // Reloading would drop the failed end, so the retry says to try again rather than to reload.
    expect(await screen.findByText('The end date could not be changed. Try again.')).toBeInTheDocument()
    expect(screen.queryByText(/Reload the page/)).toBeNull()
    expect(screen.getByLabelText(DATE)).toHaveAttribute('readonly')
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(bearedFetch).toHaveBeenLastCalledWith('processes/p1/endDate', { method: 'PUT', body: { endDate: finish } })
  })

  it('clears a refusal when the dialog closes, so reopening shows the earliest end and no alert', async () => {
    bearedFetch.mockRejectedValueOnce(refusal('the vote is too close to its end to be extended safely'))
    const { rerender, onClose } = show()

    typeEnd(later(1, '12:00'))
    fireEvent.click(screen.getByRole('button', { name: SAVE }))
    expect(await screen.findByText('The vote is too close to its end to be extended safely.')).toBeInTheDocument()

    rerender(<DialogWithChange open={false} onClose={onClose} />)
    rerender(<DialogWithChange open onClose={onClose} />)

    expect(screen.queryByText('The vote is too close to its end to be extended safely.')).toBeNull()
    expect(screen.getByLabelText(DATE)).toHaveValue(format(earliest, 'yyyy-MM-dd'))
    expect(screen.getByLabelText(TIME)).toHaveValue(format(earliest, 'HH:mm'))
  })

  it('opens the date picker on a click, not on focus, so a focus on error does not open it', () => {
    const showPicker = vi.fn()
    Object.defineProperty(HTMLInputElement.prototype, 'showPicker', { configurable: true, value: showPicker })
    show()

    fireEvent.focus(screen.getByLabelText(DATE))
    expect(showPicker).not.toHaveBeenCalled()

    fireEvent.click(screen.getByLabelText(DATE))
    expect(showPicker).toHaveBeenCalledTimes(1)
    delete (HTMLInputElement.prototype as Partial<Record<'showPicker', unknown>>).showPicker
  })

  it('shows a failure that lands while the dialog is closed as an error toast', async () => {
    let fail: (reason: unknown) => void = () => undefined
    client.jobs.waitFor.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)))
    const { rerender, onClose } = show()

    typeEnd(later(1, '12:00'))
    fireEvent.click(screen.getByRole('button', { name: SAVE }))
    await waitFor(() => expect(bearedFetch).toHaveBeenCalled())

    rerender(<DialogWithChange open={false} onClose={onClose} />)
    // The change's last updates land inside act, as they do before a user can reopen the dialog.
    await act(async () => {
      fail(new JobFailedError({ jobId: 'job-1', status: 'failed' } as never))
      await new Promise((resolve) => setTimeout(resolve, 20))
    })

    // The closed dialog says the change still runs, then how it ended.
    expect(toast).toHaveBeenCalledTimes(2)
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Extending the end date. This can take a few minutes.', type: 'info' })
    )
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'The end date could not be changed. Try again.',
        description: 'For “A vote”',
        type: 'error',
      })
    )
    // Reopening shows the failure in the alert again, without a second toast.
    rerender(<DialogWithChange open onClose={onClose} />)
    expect(await screen.findByText('The end date could not be changed. Try again.')).toBeInTheDocument()
    expect(toast).toHaveBeenCalledTimes(2)
  })

  it('shows a first-attempt timeout as an alert, since the state updates on its own', async () => {
    client.jobs.waitFor.mockRejectedValueOnce(new Error('Timed out waiting for job job-1 after 420000ms'))
    show()

    typeEnd(later(1, '12:00'))
    fireEvent.click(screen.getByRole('button', { name: SAVE }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This is taking longer than expected. The state will update on its own.'
    )
  })

  it('opens on the earliest end after a change, even when the vote moved on while it was closed', async () => {
    const { rerender, onClose } = show()
    const chosen = later(1, '12:00')
    client.elections.get.mockResolvedValue({ ...vote, endDate: chosen.toISOString() } as VotingProcessResponse)

    typeEnd(chosen)
    fireEvent.click(screen.getByRole('button', { name: SAVE }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())

    // Another admin moves the end again before this one reopens the dialog.
    const moved = later(2, '08:30')
    shown = { ...vote, endDate: moved.toISOString() } as VotingProcessResponse
    rerender(<DialogWithChange open={false} onClose={onClose} />)
    rerender(<DialogWithChange open onClose={onClose} />)

    const movedEarliest = new Date(moved.getTime() + 5 * 60_000)
    expect(screen.getByLabelText(DATE)).toHaveValue(format(movedEarliest, 'yyyy-MM-dd'))
    expect(screen.getByLabelText(TIME)).toHaveValue(format(movedEarliest, 'HH:mm'))
  })

  it('opens on the earliest end after a cancel, not on the date typed before it', () => {
    const { rerender, onClose } = show()
    typeEnd(later(3, '09:00'))

    rerender(<DialogWithChange open={false} onClose={onClose} />)
    rerender(<DialogWithChange open onClose={onClose} />)

    expect(screen.getByLabelText(DATE)).toHaveValue(format(earliest, 'yyyy-MM-dd'))
    expect(screen.getByLabelText(TIME)).toHaveValue(format(earliest, 'HH:mm'))
  })

  it('says a five-digit year is invalid, and lets Save send again without a request', async () => {
    show()

    fireEvent.change(screen.getByLabelText(DATE), { target: { value: '12026-01-01' } })
    fireEvent.change(screen.getByLabelText(TIME), { target: { value: '12:00' } })
    fireEvent.click(screen.getByRole('button', { name: SAVE }))

    expect(await screen.findByText('Enter a valid date and time.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: SAVE })).toBeEnabled()
    expect(bearedFetch).not.toHaveBeenCalled()
  })

  it('clears a date error once only the time is fixed', async () => {
    show()
    // Ninety days from the start is the last day the vote may run to: 23:59 of that day passes it, 00:00 does not.
    const last = new Date(start.getTime() + 90 * DAY)

    fireEvent.change(screen.getByLabelText(DATE), { target: { value: format(last, 'yyyy-MM-dd') } })
    fireEvent.change(screen.getByLabelText(TIME), { target: { value: '23:59' } })
    fireEvent.click(screen.getByRole('button', { name: SAVE }))
    expect(await screen.findByText(TOO_LONG)).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText(TIME), { target: { value: '00:00' } })

    await waitFor(() => expect(screen.queryByText(TOO_LONG)).toBeNull())
    expect(bearedFetch).not.toHaveBeenCalled()
  })
})

describe('ExtendEndDateDialog on a repeated hour', () => {
  const zone = process.env.TZ
  // Europe/Madrid repeats 02:00 to 03:00 on 25 October 2026. The earliest end is 02:30 CET, the second 02:30.
  const repeated = {
    ...vote,
    startDate: '2026-10-01T00:00:00Z',
    endDate: '2026-10-25T01:25:00Z',
  } as unknown as VotingProcessResponse

  beforeEach(() => {
    process.env.TZ = 'Europe/Madrid'
    clock.now = new Date('2026-10-25T00:30:00Z')
    shown = repeated
  })

  afterEach(() => {
    if (zone === undefined) delete process.env.TZ
    else process.env.TZ = zone
    clock.now = NOW
  })

  it('saves the earliest end as it is, not an hour before it', async () => {
    show()

    expect(screen.getByLabelText(TIME)).toHaveValue('02:30')
    fireEvent.click(screen.getByRole('button', { name: SAVE }))

    await waitFor(() => expect(bearedFetch).toHaveBeenCalled())
    expect(bearedFetch).toHaveBeenCalledWith('processes/p1/endDate', {
      method: 'PUT',
      body: { endDate: '2026-10-25T01:30:00Z' },
    })
  })

  it('saves a time later in the repeated hour as its second occurrence, 02:45 CET', async () => {
    show()

    fireEvent.change(screen.getByLabelText(DATE), { target: { value: '2026-10-25' } })
    fireEvent.change(screen.getByLabelText(TIME), { target: { value: '02:45' } })
    fireEvent.click(screen.getByRole('button', { name: SAVE }))

    await waitFor(() => expect(bearedFetch).toHaveBeenCalled())
    expect(bearedFetch).toHaveBeenCalledWith('processes/p1/endDate', {
      method: 'PUT',
      body: { endDate: '2026-10-25T01:45:00Z' },
    })
  })

  it('still refuses a time in the repeated hour before the earliest end, 02:15 CET', async () => {
    show()

    fireEvent.change(screen.getByLabelText(DATE), { target: { value: '2026-10-25' } })
    fireEvent.change(screen.getByLabelText(TIME), { target: { value: '02:15' } })
    fireEvent.click(screen.getByRole('button', { name: SAVE }))

    expect(await screen.findByText('The new end must be at least 5 minutes after the current one.')).toBeInTheDocument()
    expect(bearedFetch).not.toHaveBeenCalled()
  })
})
