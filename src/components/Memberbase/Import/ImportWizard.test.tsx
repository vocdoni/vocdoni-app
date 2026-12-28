import { act, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useLocation } from 'react-router'
import { ApiError, ErrorCode } from '~components/Auth/api'
import { createTestMemoryRouter, render, screen, TestRouterProvider, waitFor, within } from '~src/test-utils'
import { setReactProvidersMock } from '~src/test-utils-react-providers-mock'
import type { MemberCheckRow } from '~queries/member-imports'
import type { MemberLabel } from '~src/queries/labels'
import { hashMemberPasswords } from '~utils/member-password'
import { crumb } from '~src/router/crumbs'
import { MembersImport } from './index'

const members = vi.hoisted(() => ({
  mutateAsync: vi.fn(),
  check: vi.fn(),
  job: undefined as unknown,
  isError: false,
  refetch: vi.fn(),
  existing: 0,
  labels: [] as MemberLabel[],
  createLabel: vi.fn(),
  deleteLabel: vi.fn(),
  // When the members count was last fetched: a count fetched after the outcome is the one shown
  countAt: 0,
  record: undefined as unknown,
  revertJob: undefined as unknown,
  // The undo job's poll gives up
  revertLost: false,
  // Names of the members on the cached lists, by member id
  names: {} as Record<string, string>,
}))
const track = vi.hoisted(() => vi.fn())
// Stable, as react-query's refetch is: the hook re-reads the record once per error
const refetch = vi.hoisted(() => vi.fn(() => Promise.resolve()))
// Re-renders the wizard when a test changes the import record, as a poll of the record does
const recordListeners = vi.hoisted(() => new Set<() => void>())

// The undo's request state, set by the tests: the mock re-renders the wizard when it changes
const revertListeners = vi.hoisted(() => new Set<() => void>())
const revert = vi.hoisted(() => ({
  state: { isPending: false, data: undefined as { jobId: string } | undefined, error: null as unknown, submittedAt: 1 },
  mutate: vi.fn(),
  set(patch: Partial<{ isPending: boolean; data: { jobId: string }; error: unknown }>) {
    this.state = { ...this.state, ...patch }
    revertListeners.forEach((listener) => listener())
  },
}))

// Records whether the check step was drawn with its loader on, so a first frame of the content is caught
const checkRenders = vi.hoisted(() => [] as boolean[])
vi.mock('./CheckStep', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./CheckStep')>()
  return {
    ...actual,
    CheckStep: (props: Parameters<typeof actual.CheckStep>[0]) => {
      checkRenders.push(props.checking)
      return <actual.CheckStep {...props} />
    },
  }
})

// Passes through to the real hashing, but can hold it open to test a click during it
vi.mock('~utils/member-password', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~utils/member-password')>()
  return { ...actual, hashMemberPasswords: vi.fn(actual.hashMemberPasswords) }
})

vi.mock('~queries/member-imports', async (importOriginal) => {
  const { useSyncExternalStore } = await import('react')
  return {
    ...(await importOriginal<typeof import('~queries/member-imports')>()),
    useCheckMembers: () => ({ mutateAsync: members.check, isPending: false }),
    useImportMembers: () => ({ mutateAsync: members.mutateAsync, isPending: false }),
    useImportRecord: () => ({
      data: useSyncExternalStore(
        (listener: () => void) => {
          recordListeners.add(listener)
          return () => {
            recordListeners.delete(listener)
          }
        },
        () => members.record
      ),
      refetch,
      isError: false,
    }),
    useRevertImport: () => ({
      ...useSyncExternalStore(
        (listener: () => void) => {
          revertListeners.add(listener)
          return () => {
            revertListeners.delete(listener)
          }
        },
        () => revert.state
      ),
      mutate: revert.mutate,
    }),
  }
})

vi.mock('~src/queries/labels', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/labels')>()
  return {
    ...actual,
    useLabels: () => ({ data: { labels: members.labels, max: 10 } }),
    useCreateLabel: () => ({ mutateAsync: members.createLabel }),
    useDeleteLabel: () => ({ mutateAsync: members.deleteLabel }),
  }
})

vi.mock('~src/queries/members', () => ({
  useImportJobProgress: (jobId: string | null) =>
    jobId === 'revert-1'
      ? { data: members.revertJob, isError: members.revertLost, isFetching: false, refetch: members.refetch }
      : {
          data: jobId ? members.job : undefined,
          isError: members.isError,
          isFetching: false,
          refetch: members.refetch,
        },
  useInvalidateMembers: () => vi.fn(),
  useCachedMemberNames: (ids: string[]) =>
    new Map(ids.filter((id) => members.names[id]).map((id) => [id, members.names[id]])),
  useMembersCount: () => ({
    total: members.existing,
    dataUpdatedAt: members.countAt,
    isError: false,
    isLoading: false,
  }),
}))

vi.mock('~components/Auth/useAuth', () => ({
  useAuth: () => ({ currentAddress: '0xabc' }),
}))

vi.mock('~utils/analytics', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~utils/analytics')>()),
  trackAnalyticsEvent: track,
}))

// The default file, with a password column: Pere's email is still the bad one
const CSV_WITH_PASSWORDS = [
  'Colegio de Ejemplo · Censo 2026',
  'Nombre;Correo electrónico;Teléfono;Nº colegiado;Quota 2026;Password',
  'Anna;anna@example.org;612 345 678;00123;Sí;s3cret',
  'Pere;pere@;;00124;No;hunter2',
].join('\n')

const CSV = [
  'Colegio de Ejemplo · Censo 2026',
  'Nombre;Correo electrónico;Teléfono;Nº colegiado;Quota 2026',
  'Anna;anna@example.org;612 345 678;00123;Sí',
  'Pere;pere@;;00124;No',
].join('\n')

// Shows the query the import's links lead with, so a test can check where it lands
const MembersStub = () => (
  <>
    <h1>Members</h1>
    <p>{useLocation().search}</p>
  </>
)
const renderWizard = (url = '/admin/memberbase/import?returnTo=/admin/processes/create') => {
  const router = createTestMemoryRouter(
    [
      {
        handle: crumb(() => 'Members', '/admin/memberbase/members/1'),
        children: [
          { path: '/admin/memberbase/import', element: <MembersImport />, handle: crumb(() => 'Add members') },
          { path: '/admin/processes/create', element: <h1>Draft</h1> },
          { path: '/admin/memberbase/members/:page?', element: <MembersStub /> },
        ],
      },
    ],
    { initialEntries: [url] }
  )
  return render(<TestRouterProvider router={router} />)
}

const upload = async (user: ReturnType<typeof userEvent.setup>, csv = CSV) => {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement
  await user.upload(input, new File([csv], 'colegiados.csv', { type: 'text/csv' }))
}

// The dry run's answer for the rows it was sent, with the summary the server gives
const checked = (rows: MemberCheckRow[]) => ({
  summary: {
    total: rows.length,
    new: rows.filter((row) => row.status === 'new').length,
    changed: rows.filter((row) => row.status === 'changed').length,
    unchanged: rows.filter((row) => row.status === 'unchanged').length,
    review: rows.filter((row) => row.status === 'review').length,
  },
  rows,
})

// The default file's row with a bad email is imported without it, once the check step asks
const importWithoutEmail = async (user: ReturnType<typeof userEvent.setup>) =>
  user.click(await screen.findByRole('button', { name: 'Import it without email' }))

// The labels box of the check step is closed until it is ticked: opens it unless it already is
const openLabelsBox = async (user: ReturnType<typeof userEvent.setup>) => {
  const box = (await screen.findByRole('checkbox', { name: 'Label the members of this file' })) as HTMLInputElement
  if (!box.checked) await user.click(box)
}

// A check that answers when the test says so, to hold one run back
const deferred = <T,>() => {
  let resolve: (value: T) => void = () => {}
  const promise = new Promise<T>((done) => (resolve = done))
  return { promise, resolve }
}

// Lets the pending answers land
const flush = () => act(() => new Promise((done) => setTimeout(done, 0)))

// The import's column choice: a react-select labelled by the file's own header
const columnChoice = (header: string) => screen.getByRole('combobox', { name: header })
const choiceOf = (header: string) => columnChoice(header).closest('td') as HTMLElement

describe('MembersImport', () => {
  beforeEach(() => {
    localStorage.clear()
    // Every row is new unless a test says otherwise
    members.check
      .mockReset()
      .mockImplementation(async ({ members: sent }) => checked(sent.map(() => ({ status: 'new' }))))
    members.mutateAsync.mockReset().mockResolvedValue({ jobId: 'job-1', importId: 'import-1' })
    members.job = undefined
    members.isError = false
    members.refetch.mockReset().mockResolvedValue({})
    members.existing = 0
    members.countAt = Number.MAX_SAFE_INTEGER
    members.labels = []
    members.createLabel.mockReset().mockImplementation(async (name: string) => ({ id: `new-${name}`, name }))
    members.deleteLabel.mockReset().mockImplementation(async (id: string) => {
      members.labels = members.labels.filter((label) => label.id !== id)
      return { removedFrom: 0 }
    })
    members.record = undefined
    members.revertJob = undefined
    members.names = {}
    members.revertLost = false
    revert.mutate.mockReset()
    revert.set({ isPending: false, data: undefined, error: null })
    track.mockReset()
  })

  it('draws the check step with its loader on, never with the content, when the review opens', async () => {
    const user = userEvent.setup()
    renderWizard()
    await upload(user)
    checkRenders.length = 0

    await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
    await waitFor(() => expect(members.check).toHaveBeenCalledTimes(1))

    expect(checkRenders[0]).toBe(true)
  })

  it('shows the trail from Members on the upload and check steps', async () => {
    const user = userEvent.setup()
    renderWizard()

    const trail = screen.getByRole('navigation', { name: 'Breadcrumb' })
    expect(within(trail).getByRole('link', { name: 'Members' })).toBeInTheDocument()
    expect(within(trail).getByText('Add members')).toHaveAttribute('aria-current', 'page')

    await upload(user)
    await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
    await waitFor(() => expect(members.check).toHaveBeenCalledTimes(1))

    const checkTrail = screen.getByRole('navigation', { name: 'Breadcrumb' })
    expect(within(checkTrail).getByText('Add members')).toHaveAttribute('aria-current', 'page')
  })

  it('imports a file from upload to receipt', async () => {
    const user = userEvent.setup()
    renderWizard()

    expect(screen.getByRole('heading', { level: 1, name: 'Add members' })).toBeInTheDocument()
    expect(screen.getByText('You have no members yet. Import your list or add them one by one.')).toBeInTheDocument()
    await upload(user)

    // Match: the columns are matched by themselves, the title row above them is skipped
    expect(await screen.findByText('We matched 4 of 5 columns. Check them, then continue.')).toBeInTheDocument()
    expect(choiceOf('Nombre')).toHaveTextContent('First name')
    expect(choiceOf('Correo electrónico')).toHaveTextContent('Email')
    expect(choiceOf('Nº colegiado')).toHaveTextContent('Member Number')
    // The column that is not imported is folded away until it is shown
    expect(screen.getByText('1 column is not imported: “Quota 2026”. Your file is not touched.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Show it' }))
    expect(choiceOf('Quota 2026')).toHaveTextContent('Do not import')
    // Leaving now would lose the matched file
    const leave = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(leave)
    expect(leave.defaultPrevented).toBe(true)
    await user.click(screen.getByRole('button', { name: 'Continue: check the members' }))
    expect(track).toHaveBeenCalledWith({
      name: 'members_import_mapped',
      props: { auto_pct: 80, is_template: false, extra_columns: 0 },
    })

    // Check: the file is checked once, and the row with a bad email waits for an answer
    await waitFor(() => expect(members.check).toHaveBeenCalledTimes(1))
    expect(screen.getByText(/1 to fix here · 0 kept in Members for later/)).toBeInTheDocument()
    expect(screen.getByText('This email isn’t valid. Fix it, or import without it.')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Email' })).toHaveValue('pere@')

    await importWithoutEmail(user)
    await user.click(await screen.findByRole('button', { name: 'Import 2 new members' }))

    expect(members.mutateAsync).toHaveBeenCalledWith({
      members: [
        { name: 'Anna', email: 'anna@example.org', phone: '612345678', memberNumber: '00123' },
        { name: 'Pere', memberNumber: '00124' },
      ],
      source: { name: 'colegiados.csv' },
    })
    expect(track).toHaveBeenCalledWith({
      name: 'members_import_started',
      props: { total_rows: 2, method: 'file' },
    })
    expect(localStorage.getItem('memberbaseImportJobId:0xabc')).toBe('job-1')
    expect(screen.getByRole('heading', { name: 'Importing the members' })).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Import progress' })).toBeInTheDocument()
    const leaveAfter = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(leaveAfter)
    expect(leaveAfter.defaultPrevented).toBe(false)
  })

  it('marks the current one of the three steps on match, review and import', async () => {
    const user = userEvent.setup()
    renderWizard()
    expect(screen.queryByRole('list', { name: 'Import steps' })).toBeNull()
    await upload(user)
    const steps = within(await screen.findByRole('list', { name: 'Import steps' }))
    expect(steps.getByText('Review').closest('li')).toHaveAttribute('aria-current', 'step')
    expect(steps.getByText('File').closest('li')).not.toHaveAttribute('aria-current')

    await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
    expect(steps.getByText('Review').closest('li')).toHaveAttribute('aria-current', 'step')

    await importWithoutEmail(user)
    await user.click(await screen.findByRole('button', { name: 'Import 2 new members' }))
    await waitFor(() => expect(steps.getByText('Import').closest('li')).toHaveAttribute('aria-current', 'step'))
  })

  it('marks no step once the import job is completed', async () => {
    members.job = { jobId: 'job-1', status: 'completed', result: { added: 2, total: 2, progress: 100 }, errors: [] }
    const user = userEvent.setup()
    renderWizard()
    await upload(user)
    await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
    await importWithoutEmail(user)
    await user.click(screen.getByRole('button', { name: 'Import 2 new members' }))

    expect(await screen.findByRole('heading', { name: 'Import done' })).toBeInTheDocument()
    const steps = within(screen.getByRole('list', { name: 'Import steps' }))
    expect(steps.getByText('Import').closest('li')).not.toHaveAttribute('aria-current')
  })

  it('goes back to the file from the columns step, and starts another file from the result', async () => {
    const user = userEvent.setup()
    renderWizard()
    await upload(user)
    await user.click(await screen.findByRole('button', { name: 'Choose another file' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Add members' })).toBeInTheDocument()
    expect(screen.getByText('colegiados.csv')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
    members.job = { jobId: 'job-1', status: 'completed', result: { added: 2, total: 2, progress: 100 }, errors: [] }
    await importWithoutEmail(user)
    await user.click(await screen.findByRole('button', { name: 'Import 2 new members' }))
    await user.click(await screen.findByRole('button', { name: 'Import another file' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Add members' })).toBeInTheDocument()
    expect(screen.queryByText('colegiados.csv')).toBeNull()
  })

  // Sends the file to the import and waits for the done step, whatever the job then reports
  const importFile = async (user: ReturnType<typeof userEvent.setup>) => {
    await upload(user)
    await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
    await importWithoutEmail(user)
    await user.click(await screen.findByRole('button', { name: 'Import 2 new members' }))
  }

  it('announces the same outcome again when a second file is imported', async () => {
    members.job = { jobId: 'job-1', status: 'completed', result: { added: 2, total: 2, progress: 100 }, errors: [] }
    const user = userEvent.setup()
    renderWizard()
    await importFile(user)
    // The outcome also names a row imported without a value, so only its start is matched
    const announced = { selector: '[role="status"]' }
    expect(await screen.findByText(/^2 members added/, announced)).toBeInTheDocument()

    await user.click(await screen.findByRole('button', { name: 'Import another file' }))
    expect(screen.queryByText(/^2 members added/, announced)).toBeNull()
    await importFile(user)

    expect(await screen.findByText(/^2 members added/, announced)).toBeInTheDocument()
  })

  it('counts the running import from its progress, since the backend adds the counts only at the end', async () => {
    members.job = {
      jobId: 'job-1',
      status: 'pending',
      result: { total: 200, progress: 50 },
      errors: [],
    }
    const user = userEvent.setup()
    renderWizard()
    await importFile(user)

    expect(await screen.findByText('Row 100 of 200')).toBeInTheDocument()
  })

  it('shows no row count before the running import has done a row', async () => {
    members.job = { jobId: 'job-1', status: 'pending', result: { total: 30, progress: 0 }, errors: [] }
    const user = userEvent.setup()
    renderWizard()
    await importFile(user)

    expect(await screen.findByRole('progressbar', { name: 'Import progress' })).toBeInTheDocument()
    expect(screen.queryByText(/^Row \d+ of/)).not.toBeInTheDocument()
  })

  it('offers a retry when the server failed the job before adding a row, and keeps the choices', async () => {
    members.job = { jobId: 'job-1', status: 'failed', result: { added: 0, total: 2, progress: 0 }, errors: [] }
    const user = userEvent.setup()
    renderWizard()
    await importFile(user)

    await user.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(document.querySelector('[data-step="review"]')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Import 2 new members' })).toBeInTheDocument()
    expect(members.mutateAsync).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['no result at all', undefined],
    ['a total but no added count', { total: 3 }],
  ])('offers a retry when the server failed the job with %s', async (_, result) => {
    members.job = { jobId: 'job-1', status: 'failed', result, errors: [] }
    const user = userEvent.setup()
    renderWizard()
    await importFile(user)

    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('checks the job again after a lost poll, and does not send the file again', async () => {
    members.isError = true
    const user = userEvent.setup()
    renderWizard()
    await importFile(user)

    expect(await screen.findByRole('heading', { name: 'We can’t tell how the import is going' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Import result' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Check again' }))
    expect(members.refetch).toHaveBeenCalledTimes(1)
    expect(members.mutateAsync).toHaveBeenCalledTimes(1)
  })

  it('puts the way back first and Go to Members after it when the import came from a return path', async () => {
    members.job = { jobId: 'job-1', status: 'completed', result: { added: 2, total: 2, progress: 100 }, errors: [] }
    const user = userEvent.setup()
    renderWizard()
    await importFile(user)

    const back = await screen.findByRole('button', { name: 'Back to your draft' })
    const goToMembers = screen.getByRole('button', { name: 'Go to Members' })
    expect(back.compareDocumentPosition(goToMembers) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('moves the focus to the title of each new step, not on the first render', async () => {
    const user = userEvent.setup()
    renderWizard()
    expect(screen.getByRole('heading', { level: 1, name: 'Add members' })).not.toHaveFocus()

    await upload(user)
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'What is in each column?' })).toHaveFocus()
    )
    await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Check the members' })).toHaveFocus())
  })

  it('asks before leaving the match step, and stays or leaves on the answer', async () => {
    const user = userEvent.setup()
    renderWizard()
    await upload(user)
    await screen.findByText('We matched 4 of 5 columns. Check them, then continue.')

    await user.click(screen.getByRole('link', { name: 'Members' }))
    expect(await screen.findByRole('dialog')).toHaveTextContent('Nothing has been imported')
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Carry on with the file' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByRole('heading', { level: 1, name: 'What is in each column?' })).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'Members' }))
    await user.click(await screen.findByRole('button', { name: 'Yes, leave without importing' }))
    expect(await screen.findByRole('heading', { name: 'Members' })).toBeInTheDocument()
  })

  it('shows the receipt and the rows the job could not take whole', async () => {
    members.job = {
      jobId: 'job-1',
      status: 'completed',
      result: { added: 2, total: 2, progress: 100 },
      errors: ['line 2: invalid phone number "6"'],
    }
    const user = userEvent.setup()
    renderWizard()
    await upload(user)
    await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
    await importWithoutEmail(user)
    await user.click(screen.getByRole('button', { name: 'Import 2 new members' }))

    expect(await screen.findByRole('heading', { name: 'Import done' })).toBeInTheDocument()
    expect(screen.getByText('new members').nextElementSibling).toHaveTextContent('2')
    expect(screen.queryByText('What we did for you')).toBeNull()
    expect(screen.queryByText(/Matched 4 of 5 columns/)).toBeNull()
    // The rows with a problem are a table: the file row, the name and what happened
    expect(screen.getByRole('columnheader', { name: 'Name and surname' })).toBeInTheDocument()
    expect(
      within(screen.getByRole('row', { name: /Pere/ }))
        .getAllByRole('cell')
        .map((cell) => cell.textContent)
    ).toEqual(['4', 'Pere', 'The email isn’t valid, so it was left out. The mobile isn’t valid, so it was left out.'])
    // The failed rows can be downloaded
    expect(screen.getByRole('button', { name: 'Download the row with a problem' })).toBeInTheDocument()
    // The receipt says how the job went, so the members list stops following it
    await waitFor(() => expect(localStorage.getItem('memberbaseImportJobId:0xabc')).toBeNull())

    await user.click(screen.getByRole('button', { name: 'Back to your draft' }))
    expect(screen.getByRole('heading', { name: 'Draft' })).toBeInTheDocument()
    expect(track).toHaveBeenCalledWith({ name: 'members_import_next_clicked', props: { next: 'return' } })
  })

  it('explains what is missing before matching on', async () => {
    const user = userEvent.setup()
    renderWizard()
    await upload(user, 'Quota\nSí\n')

    expect(await screen.findByText('To continue, choose which column has the name.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continue: check the members' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.queryByRole('button', { name: /^Import/ })).toBeNull()
  })

  it('sends an extra column under other only when it is kept, and guards the review step', async () => {
    const user = userEvent.setup()
    renderWizard()
    await upload(user)
    await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))

    // Still on the review step: leaving would lose the reviewed file
    const leave = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(leave)
    expect(leave.defaultPrevented).toBe(true)

    // Back to match, keep the quota column as extra info
    await user.click(screen.getByRole('button', { name: 'Back' }))
    await user.click(screen.getByRole('button', { name: 'Show it' }))
    await user.click(columnChoice('Quota 2026'))
    await user.click(await screen.findByRole('option', { name: 'Keep as extra info' }))
    expect(choiceOf('Quota 2026')).toHaveTextContent('Keep as extra info')
    await user.click(screen.getByRole('button', { name: 'Continue: check the members' }))
    await importWithoutEmail(user)
    await user.click(screen.getByRole('button', { name: 'Import 2 new members' }))

    await waitFor(() => expect(members.mutateAsync).toHaveBeenCalledTimes(1))
    expect(members.mutateAsync).toHaveBeenCalledWith({
      members: [
        {
          name: 'Anna',
          email: 'anna@example.org',
          phone: '612345678',
          memberNumber: '00123',
          other: { 'Quota 2026': 'Sí' },
        },
        { name: 'Pere', memberNumber: '00124', other: { 'Quota 2026': 'No' } },
      ],
      source: { name: 'colegiados.csv' },
    })
  })

  it('ignores a return path outside the dashboard', async () => {
    members.job = { jobId: 'job-1', status: 'completed', result: { added: 2, total: 2 }, errors: [] }
    const user = userEvent.setup()
    renderWizard('/admin/memberbase/import?returnTo=https://evil.example/admin/')
    await upload(user)
    await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
    await importWithoutEmail(user)
    await user.click(screen.getByRole('button', { name: 'Import 2 new members' }))

    expect(await screen.findByRole('heading', { name: 'Import done' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Back to your draft' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Show the 2 new members' })).toBeInTheDocument()
  })

  it('explains a file it cannot use', async () => {
    const user = userEvent.setup({ applyAccept: false })
    renderWizard()
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    await user.upload(input, new File(['x'], 'photo.png', { type: 'image/png' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Wrong file format. It must be a CSV, XLS, XLSX or ODS file.'
    )
  })

  it('offers a call for a big file before matching it', async () => {
    const user = userEvent.setup()
    renderWizard()
    const rows = Array.from({ length: 2001 }, (_, i) => `Person ${i};person${i}@example.org`)
    await upload(user, ['Name;Email', ...rows].join('\n'))

    expect(await screen.findByText('Big file? We can import it with you on a 20-min call.')).toBeInTheDocument()
    expect(screen.getByText('2,001 rows with members · 2 columns')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByText('We recognised them all by their name.')).toBeInTheDocument()
  })

  it('sends passwords hashed, and leaves out the rows whose password is too weak once they are answered', async () => {
    // The hash of 's3cret' for this organization: see utils/member-password
    const S3CRET_HASH = '2f7e83a0b19a82fa9a5dc6ecc6ff44ec82679ea87012a7187bd3313366bf277e'
    setReactProvidersMock({
      useOrganization: () => ({ organization: { address: '0x00000000000000000000000000000000000000AA' } }),
    })
    const user = userEvent.setup()
    renderWizard()
    await upload(
      user,
      'Name;Email;Password\nAnna;anna@example.org;s3cret\nPere;pere@example.org;abc\nJoan;joan@example.org;\n'
    )

    expect(
      await screen.findByText('We recognised all 3 columns by their name, so you came straight here.')
    ).toBeInTheDocument()
    // A password is never shown, not even from the organizer's own file, and the check never gets one
    expect(screen.queryByText(/s3cret/)).toBeNull()
    await waitFor(() => expect(members.check).toHaveBeenCalledTimes(1))
    expect(JSON.stringify(members.check.mock.calls)).not.toContain('s3cret')
    expect(members.check.mock.calls[0][0].members[0]).toEqual({
      name: 'Anna',
      email: 'anna@example.org',
      password: S3CRET_HASH,
    })

    expect(
      screen.getByText(
        'This password is too weak: use at least 6 characters, including a letter and a number, or the row isn’t imported.'
      )
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Don’t import it' }))
    await user.click(await screen.findByRole('button', { name: 'Import 2 new members' }))

    await waitFor(() => expect(members.mutateAsync).toHaveBeenCalledTimes(1))
    expect(members.mutateAsync).toHaveBeenCalledWith({
      members: [
        { name: 'Anna', email: 'anna@example.org', password: S3CRET_HASH },
        { name: 'Joan', email: 'joan@example.org' },
      ],
      source: { name: 'colegiados.csv' },
    })
    expect(JSON.stringify(members.mutateAsync.mock.calls)).not.toContain('s3cret')
  })

  it('leaves out the rows with neither a name nor a surname once they are answered', async () => {
    const user = userEvent.setup()
    renderWizard()
    await upload(user, 'Name;Email\nAnna;anna@example.org\n;joan@example.org\n')

    await waitFor(() =>
      expect(screen.getByText('Add their name or surname, or the row isn’t imported.')).toBeInTheDocument()
    )
    await user.click(await screen.findByRole('button', { name: 'Don’t import it' }))
    await user.click(await screen.findByRole('button', { name: 'Import 1 new member' }))

    await waitFor(() => expect(members.mutateAsync).toHaveBeenCalledTimes(1))
    expect(members.mutateAsync).toHaveBeenCalledWith({
      members: [{ name: 'Anna', email: 'anna@example.org' }],
      source: { name: 'colegiados.csv' },
    })
  })

  it('calls no API when every row is left out for its password', async () => {
    setReactProvidersMock({
      useOrganization: () => ({ organization: { address: '0x00000000000000000000000000000000000000AA' } }),
    })
    const user = userEvent.setup()
    renderWizard()
    await upload(user, 'Name;Email;Password\nAnna;anna@example.org;abc\n')
    const importButton = await screen.findByRole('button', { name: 'Nothing to import' })
    expect(importButton).toHaveAttribute('aria-disabled', 'true')
    await user.click(importButton)

    expect(members.mutateAsync).not.toHaveBeenCalled()
  })

  it('refuses a file that takes the organization past the member limit', async () => {
    // The members it has count too: 49,999 plus the two people in the file
    members.existing = 49_999
    const user = userEvent.setup()
    renderWizard()
    await upload(user)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'It would go over 50,000 members: the file and your list add up to 50001. To go over 50,000, talk to the Vocdoni team first, from Help.'
    )
    expect(screen.queryByText(/We matched/)).toBeNull()
  })

  it('names a duplicate row without a name in words, not a dash', async () => {
    const user = userEvent.setup()
    renderWizard()
    await upload(user, 'Name;Email\n;same@example.org\n;same@example.org\n')

    await waitFor(() =>
      expect(
        screen.getByText('This member is in the file more than once. Keep one of the rows, or leave them all out.')
      ).toBeInTheDocument()
    )
    expect(screen.queryByText('—')).toBeNull()
  })

  it('imports once when the button is clicked again while the passwords are hashed', async () => {
    setReactProvidersMock({
      useOrganization: () => ({ organization: { address: '0x00000000000000000000000000000000000000AA' } }),
    })
    const actual = await vi.importActual<typeof import('~utils/member-password')>('~utils/member-password')
    let release = () => {}
    const hashing = new Promise<void>((resolve) => (release = resolve))
    // The first hashing is the check's, which runs unheld; the import's waits for the release
    vi.mocked(hashMemberPasswords)
      .mockImplementationOnce((...args) => actual.hashMemberPasswords(...args))
      .mockImplementationOnce(async (...args) => {
        await hashing
        return actual.hashMemberPasswords(...args)
      })
    const user = userEvent.setup()
    renderWizard()
    await upload(user, 'Name;Email;Password\nAnna;anna@example.org;s3cret\n')

    const importButton = await screen.findByRole('button', { name: 'Import 1 new member' })
    fireEvent.click(importButton)
    fireEvent.click(importButton)
    release()

    await waitFor(() => expect(members.mutateAsync).toHaveBeenCalledTimes(1))
  })

  it('says it cannot tell how the import went when the poll keeps failing, and checks again', async () => {
    members.job = { jobId: 'job-1', status: 'pending', result: { progress: 40 }, errors: [] }
    members.isError = true
    const user = userEvent.setup()
    renderWizard()
    await upload(user)
    await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
    await importWithoutEmail(user)
    await user.click(screen.getByRole('button', { name: 'Import 2 new members' }))

    expect(await screen.findByRole('heading', { name: 'We can’t tell how the import is going' })).toBeInTheDocument()
    expect(screen.queryByText(/didn’t finish/)).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Check again' }))
    expect(members.refetch).toHaveBeenCalledTimes(1)
  })

  it('lists the rows of a failed batch as maybe not imported, without the backend text', async () => {
    members.job = {
      jobId: 'job-1',
      status: 'completed',
      result: { added: 0, total: 2, progress: 100 },
      errors: ['lines 1-2: E11000 duplicate key error collection: org_members index: email_1'],
    }
    const user = userEvent.setup()
    renderWizard()
    await upload(user)
    await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
    await importWithoutEmail(user)
    await user.click(screen.getByRole('button', { name: 'Import 2 new members' }))

    expect(await screen.findByText('2 rows may not have been imported')).toBeInTheDocument()
    expect(screen.getByText('Check the list before importing them again.')).toBeInTheDocument()
    expect(
      within(screen.getByRole('row', { name: /Anna/ }))
        .getAllByRole('cell')
        .map((cell) => cell.textContent)
    ).toEqual(['3', 'Anna', 'It may not have been imported.'])
    expect(screen.queryByText(/E11000/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Download the 2 rows with a problem' })).toBeInTheDocument()
  })

  it('moves the focus to the step title on each step, and reads the outcome from one live region', async () => {
    members.job = { jobId: 'job-1', status: 'completed', result: { added: 2, total: 2, progress: 100 }, errors: [] }
    const user = userEvent.setup()
    renderWizard()
    const title = screen.getByRole('heading', { level: 1, name: 'Add members' })
    const status = screen.getByRole('status')
    expect(status).toBeEmptyDOMElement()

    await upload(user)
    expect(await screen.findByText('We matched 4 of 5 columns. Check them, then continue.')).toBeInTheDocument()
    await waitFor(() => expect(title).toHaveFocus())
    await user.click(screen.getByRole('button', { name: 'Continue: check the members' }))
    await waitFor(() => expect(title).toHaveFocus())

    await importWithoutEmail(user)
    await user.click(await screen.findByRole('button', { name: 'Import 2 new members' }))
    await waitFor(() => expect(status).toHaveTextContent('2 members added'))
    // Still the same region: it was not remounted with the done step
    expect(status).toBeInTheDocument()
  })

  it('counts a failed batch it cannot place on the batch card, not the other one', async () => {
    members.job = {
      jobId: 'job-1',
      status: 'completed',
      result: { added: 2, total: 2, progress: 100 },
      errors: ['lines 9-10: E11000 duplicate key error'],
    }
    const user = userEvent.setup()
    renderWizard()
    await upload(user)
    await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
    await importWithoutEmail(user)
    await user.click(screen.getByRole('button', { name: 'Import 2 new members' }))

    expect(await screen.findByText('2 rows may not have been imported')).toBeInTheDocument()
    expect(screen.getByText('It may not have been imported.')).toBeInTheDocument()
    expect(screen.queryByText(/E11000/)).toBeNull()
  })

  it('reads the failure card titles out with the count', async () => {
    const user = userEvent.setup()
    renderWizard()
    const status = screen.getByRole('status')
    members.job = {
      jobId: 'job-1',
      status: 'completed',
      result: { added: 2, total: 2, progress: 100 },
      errors: ['line 2: invalid phone number "6"'],
    }
    await upload(user)
    await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
    await importWithoutEmail(user)
    await user.click(screen.getByRole('button', { name: 'Import 2 new members' }))

    await waitFor(() =>
      expect(status).toHaveTextContent('2 members added. One row was imported without a value we couldn’t use')
    )
  })

  it('goes straight to the review when every column is known by its name, and says so', async () => {
    const user = userEvent.setup()
    renderWizard()
    await upload(user, 'Name;Email\nAnna;anna@example.org\n')

    expect(
      await screen.findByText('We recognised all 2 columns by their name, so you came straight here.')
    ).toBeInTheDocument()
    expect(document.querySelector('[data-step="review"]')).toBeInTheDocument()
    expect(track).toHaveBeenCalledWith({
      name: 'members_import_mapped',
      props: { auto_pct: 100, is_template: false, extra_columns: 0 },
    })
  })

  it('goes back to the columns from the skipped review, and the review after them has no notice', async () => {
    const user = userEvent.setup()
    renderWizard()
    await upload(user, 'Name;Email\nAnna;anna@example.org\n')
    await user.click(await screen.findByRole('button', { name: 'Review the columns' }))

    expect(screen.getByRole('heading', { level: 1, name: 'What is in each column?' })).toBeInTheDocument()
    expect(choiceOf('Name')).toHaveTextContent('First name')
    await user.click(screen.getByRole('button', { name: 'Continue: check the members' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Check the members' })).toBeInTheDocument()
    expect(screen.queryByText(/came straight here/)).toBeNull()
  })

  it('goes back to the columns from the review of a skipped file, not to the upload', async () => {
    const user = userEvent.setup()
    renderWizard()
    await upload(user, 'Name;Email\nAnna;anna@example.org\n')
    await user.click(await screen.findByRole('button', { name: 'Back' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'What is in each column?' })).toBeInTheDocument()
  })

  it('re-matches the columns when another row is marked as the column names', async () => {
    const user = userEvent.setup()
    renderWizard()
    await upload(user)
    await screen.findByText('We matched 4 of 5 columns. Check them, then continue.')

    await user.click(screen.getByRole('button', { name: 'Change the row with the column names' }))
    expect(screen.getByRole('button', { name: 'Change the row with the column names' })).toHaveAttribute(
      'aria-expanded',
      'true'
    )
    await user.click(screen.getByRole('radio', { name: /^Row 1/ }))

    expect(await screen.findByText('To continue, choose which column has the name.')).toBeInTheDocument()
    expect(screen.queryByText('We matched 4 of 5 columns. Check them, then continue.')).toBeNull()
    await user.click(screen.getByRole('radio', { name: /^Row 2/ }))
    expect(await screen.findByText('We matched 4 of 5 columns. Check them, then continue.')).toBeInTheDocument()
    expect(choiceOf('Nombre')).toHaveTextContent('First name')
  })

  it('does not skip the columns when the file had to be read as Windows-1252', async () => {
    const user = userEvent.setup()
    renderWizard()
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    // Not UTF-8: the accented o is the single byte 0xF3 of Windows-1252
    const bytes = new Uint8Array([
      ...new TextEncoder().encode('Nombre;Correo electr'),
      0xf3,
      ...new TextEncoder().encode('nico\nAnna;anna@example.org\n'),
    ])
    await user.upload(input, new File([bytes], 'socis.csv', { type: 'text/csv' }))

    expect(await screen.findByText('We recognised them all by their name.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'What is in each column?' })).toBeInTheDocument()
  })

  it('does not say a file came straight to the review after another file that had to be matched', async () => {
    const user = userEvent.setup()
    renderWizard()
    await upload(user, 'Name;Email\nAnna;anna@example.org\n')
    await user.click(await screen.findByRole('button', { name: 'Choose another file' }))
    await upload(user)

    await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Check the members' })).toBeInTheDocument()
    expect(screen.queryByText(/came straight here/)).toBeNull()
  })

  it('does not say a file came straight to the review when its columns are kept on the way back', async () => {
    const user = userEvent.setup()
    renderWizard()
    await upload(user, 'Name;Email\nAnna;anna@example.org\n')
    await user.click(await screen.findByRole('button', { name: 'Choose another file' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'What is in each column?' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Continue: check the members' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Check the members' })).toBeInTheDocument()
    expect(screen.queryByText(/came straight here/)).toBeNull()
  })

  it('refuses a header row with no member under it, and keeps the row that was marked', async () => {
    const user = userEvent.setup()
    renderWizard()
    await upload(user, 'Nombre;Correo electrónico;Quota 2026\nAnna;anna@example.org;Sí\nPere;pere@example.org;No\n')
    await screen.findByText('We matched 2 of 3 columns. Check them, then continue.')

    await user.click(screen.getByRole('button', { name: 'Change the row with the column names' }))
    await user.click(screen.getByRole('radio', { name: /^Row 3/ }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'There are no members under that row. Mark the row with the column names.'
    )
    expect(screen.getByRole('radio', { name: /^Row 1/ })).toBeChecked()
    expect(screen.getByRole('radio', { name: /^Row 3/ })).not.toBeChecked()
    expect(screen.getByText('We matched 2 of 3 columns. Check them, then continue.')).toBeInTheDocument()
  })

  it('forgets the fixes made to the rows when another header row is marked', async () => {
    const user = userEvent.setup()
    renderWizard()
    await upload(user)
    await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
    const email = await screen.findByRole('textbox', { name: 'Email' })
    await user.clear(email)
    await user.type(email, 'pere@example.org{enter}')
    await waitFor(() => expect(screen.queryByText('This email isn’t valid. Fix it, or import without it.')).toBeNull())

    await user.click(screen.getByRole('button', { name: 'Back' }))
    await user.click(screen.getByRole('button', { name: 'Change the row with the column names' }))
    await user.click(screen.getByRole('radio', { name: /^Row 1/ }))
    await user.click(screen.getByRole('radio', { name: /^Row 2/ }))
    await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))

    expect(await screen.findByRole('textbox', { name: 'Email' })).toHaveValue('pere@')
    expect(screen.getByText('This email isn’t valid. Fix it, or import without it.')).toBeInTheDocument()
  })

  it('checks more than 2,000 rows in chunks, one call after the other, and merges the verdicts in file order', async () => {
    members.check.mockImplementation(async ({ members: sent }) =>
      checked(
        sent.map((member) =>
          member.email === 'person2000@example.org'
            ? { status: 'changed', memberId: 'member-2000', changes: [{ field: 'name', from: 'Old' }] }
            : { status: 'new' }
        )
      )
    )
    const user = userEvent.setup()
    renderWizard()
    const rows = Array.from({ length: 2001 }, (_, i) => `Person ${i};person${i}@example.org`)
    await upload(user, ['Name;Email', ...rows].join('\n'))
    await user.click(await screen.findByRole('button', { name: 'Continue' }))
    await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))

    await waitFor(() => expect(members.check).toHaveBeenCalledTimes(2))
    expect(members.check.mock.calls[0][0].members).toHaveLength(2000)
    expect(members.check.mock.calls[1][0].members).toEqual([{ name: 'Person 2000', email: 'person2000@example.org' }])
    // The 2,001st row is the one the second call answered as a change: the figures count both chunks
    expect(await screen.findByRole('button', { name: 'Import 2,000 new members and update 1' })).toBeEnabled()
  })

  it('checks the rows the import sends, and checks them again when a fix sends another', async () => {
    // The server marks a later copy of a name an earlier row was sent under as a duplicate in the file
    members.check.mockImplementation(async ({ members: sent }) =>
      checked(
        sent.map((member, index) =>
          sent.findIndex((other) => other.name === member.name) < index
            ? { status: 'review', reason: 'duplicateInFile' }
            : { status: 'new' }
        )
      )
    )
    const user = userEvent.setup()
    renderWizard()
    await upload(user, 'Name;Email\nNuria;not-an-email\nPere;pere@example.org\nNuria;\n')

    // The invalid row is not sent: the check gets Pere and the second Nuria only
    await waitFor(() => expect(members.check).toHaveBeenCalledTimes(1))
    expect(members.check.mock.calls[0][0].members.map((member: { name: string }) => member.name)).toEqual([
      'Pere',
      'Nuria',
    ])
    expect(await screen.findByRole('button', { name: 'Import 2 new members' })).toBeEnabled()

    const email = await screen.findByRole('textbox', { name: 'Email' })
    await user.clear(email)
    await user.type(email, 'nuria@example.org')
    await user.click(screen.getByRole('button', { name: 'Save the fix' }))

    await waitFor(() => expect(members.check).toHaveBeenCalledTimes(2))
    expect(members.check.mock.calls[1][0].members.map((member: { name: string }) => member.name)).toEqual([
      'Nuria',
      'Pere',
      'Nuria',
    ])
    expect(await screen.findByText(/kept in Members for later/)).toBeInTheDocument()
  })

  it('imports the rows the check sent', async () => {
    members.check.mockImplementation(async ({ members: sent }) =>
      checked(
        sent.map((member, index) =>
          sent.findIndex((other) => other.name === member.name) < index
            ? { status: 'review', reason: 'duplicateInFile' }
            : { status: 'new' }
        )
      )
    )
    const user = userEvent.setup()
    renderWizard()
    await upload(user, 'Name;Email\nNuria;not-an-email\nPere;pere@example.org\nNuria;\n')
    await waitFor(() => expect(members.check).toHaveBeenCalledTimes(1))

    await user.click(await screen.findByRole('button', { name: 'Import 2 new members' }))

    await waitFor(() => expect(members.mutateAsync).toHaveBeenCalledTimes(1))
    expect(members.mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        members: [{ name: 'Pere', email: 'pere@example.org' }, { name: 'Nuria' }],
      })
    )
  })

  it('checks again without a queued row the admin leaves out', async () => {
    members.check.mockImplementation(async ({ members: sent }) =>
      checked(
        sent.map((member, index) =>
          sent.findIndex((other) => other.name === member.name) < index
            ? { status: 'review', reason: 'duplicateInFile' }
            : { status: 'new' }
        )
      )
    )
    const user = userEvent.setup()
    renderWizard()
    await upload(user, 'Name;Email\nNuria;\nPere;pere@example.org\nNuria;\n')
    await waitFor(() => expect(members.check).toHaveBeenCalledTimes(1))

    // The one row queued for Members: its card's button has no row in its name
    await user.click(await screen.findByRole('button', { name: 'Don’t import it' }))

    await waitFor(() => expect(members.check).toHaveBeenCalledTimes(2))
    expect(members.check.mock.calls[1][0].members.map((member: { name: string }) => member.name)).toEqual([
      'Nuria',
      'Pere',
    ])
  })

  it('keeps a row imported without its email listed while its check is pending', async () => {
    // The quiet check that follows the answer is held back: the row has no verdict until it lands
    const held = deferred<ReturnType<typeof checked>>()
    members.check.mockImplementation(async ({ members: sent }) => {
      if (members.check.mock.calls.length === 2) return held.promise
      return checked(sent.map(() => ({ status: 'new' })))
    })
    const user = userEvent.setup()
    renderWizard()
    await upload(user, 'Name;Email\nAnna;-\nPere;pere@example.org\n')
    await waitFor(() => expect(members.check).toHaveBeenCalledTimes(1))

    await importWithoutEmail(user)

    await waitFor(() => expect(members.check).toHaveBeenCalledTimes(2))
    expect(await screen.findByText('Imported without email')).toBeInTheDocument()
  })

  it('checks the file again when a fix is saved, with the fixed row in it', async () => {
    const user = userEvent.setup()
    renderWizard()
    await upload(user)
    await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
    // Pere's bad email is not sent: only Anna is checked
    await waitFor(() => expect(members.check).toHaveBeenCalledTimes(1))
    expect(members.check.mock.calls[0][0].members.map((member: { name: string }) => member.name)).toEqual(['Anna'])

    const email = await screen.findByRole('textbox', { name: 'Email' })
    await user.clear(email)
    await user.type(email, 'pere@example.org')
    await user.click(screen.getByRole('button', { name: 'Save the fix' }))

    await waitFor(() => expect(members.check).toHaveBeenCalledTimes(2))
    expect(members.check.mock.calls[1][0].members.map((member: { name: string }) => member.name)).toEqual([
      'Anna',
      'Pere',
    ])
  })

  it('checks the kept row of a file duplicate once it is kept', async () => {
    const user = userEvent.setup()
    renderWizard()
    await upload(user, 'Name;Email\nAnna;same@example.org\nAnna;same@example.org\n')
    await screen.findByText(/^We recognised all 2 columns/)
    // Neither copy is sent while the duplicate is open
    expect(members.check).not.toHaveBeenCalled()

    await user.click(await screen.findByRole('button', { name: 'Keep this one, row 3' }))

    await waitFor(() => expect(members.check).toHaveBeenCalledTimes(1))
    expect(members.check).toHaveBeenLastCalledWith({ members: [{ name: 'Anna', email: 'same@example.org' }] })
  })

  it('checks the row left in a file duplicate when its twin is left out', async () => {
    const user = userEvent.setup()
    renderWizard()
    await upload(user, 'Name;Email\nAnna;same@example.org\nAnna;same@example.org\n')
    await screen.findByText(/^We recognised all 2 columns/)

    await user.click(await screen.findByRole('button', { name: 'Don’t import it, row 2' }))

    await waitFor(() => expect(members.check).toHaveBeenCalledTimes(1))
    expect(members.check).toHaveBeenLastCalledWith({ members: [{ name: 'Anna', email: 'same@example.org' }] })
  })

  it('reopens a file duplicate settled by leaving out its twin', async () => {
    const user = userEvent.setup()
    renderWizard()
    await upload(user, 'Name;Email\nAnna;same@example.org\nAnna;same@example.org\n')
    await screen.findByText(/^We recognised all 2 columns/)

    await user.click(await screen.findByRole('button', { name: 'Don’t import it, row 2' }))
    await user.click(await screen.findByRole('button', { name: 'Look at it again, row 2' }))

    expect(await screen.findByRole('button', { name: 'Keep this one, row 2' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Keep this one, row 3' })).toBeInTheDocument()
  })

  it('keeps a row left out before the keep out of the reopened group', async () => {
    const user = userEvent.setup()
    renderWizard()
    await upload(user, 'Name;Email\nAnna;same@example.org\nAnna;same@example.org\nAnna;same@example.org\n')
    await screen.findByText(/^We recognised all 2 columns/)

    await user.click(await screen.findByRole('button', { name: 'Don’t import it, row 4' }))
    await user.click(await screen.findByRole('button', { name: 'Keep this one, row 2' }))
    await user.click(await screen.findByRole('button', { name: 'Look at it again, row 2' }))

    expect(await screen.findByRole('button', { name: 'Keep this one, row 2' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Keep this one, row 3' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Look at it again, row 4' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Keep this one, row 4' })).not.toBeInTheDocument()
  })

  it('puts back a row left out before the keep when it is looked at again', async () => {
    const user = userEvent.setup()
    renderWizard()
    await upload(user, 'Name;Email\nAnna;same@example.org\nAnna;same@example.org\nAnna;same@example.org\n')
    await screen.findByText(/^We recognised all 2 columns/)

    await user.click(await screen.findByRole('button', { name: 'Don’t import it, row 4' }))
    await user.click(await screen.findByRole('button', { name: 'Keep this one, row 2' }))
    await user.click(await screen.findByRole('button', { name: 'Look at it again, row 4' }))

    expect(await screen.findByRole('button', { name: 'Keep this one, row 4' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Keep this one, row 2' })).toBeInTheDocument()
    expect(screen.queryByText('Not imported')).not.toBeInTheDocument()
  })

  it('lists a row left out that a column change clears, and puts it back to the check', async () => {
    const user = userEvent.setup()
    renderWizard()
    await upload(user, 'Name;Email\nAnna;anna@example.org\nPere;pere@\n')
    await user.click(await screen.findByRole('button', { name: 'Don’t import it' }))

    // Back, the email column left out: Pere's email is no longer checked, so the row is clean and still left out
    await user.click(screen.getByRole('button', { name: 'Back' }))
    await user.click(columnChoice('Email'))
    await user.click(await screen.findByRole('option', { name: 'Do not import' }))
    await user.click(screen.getByRole('button', { name: 'Continue: check the members' }))

    // Nothing is left to review, so the check opens on another group: the row is listed under To review
    await user.click(await screen.findByRole('radio', { name: /To review/ }))
    expect(await screen.findByText('Not imported')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Look at it again' }))
    expect(await screen.findByRole('button', { name: 'Import 2 new members' })).toBeInTheDocument()
    expect(screen.queryByText('Not imported')).not.toBeInTheDocument()
  })

  it('imports an unchanged member whose only new value is a password, which the check cannot compare', async () => {
    setReactProvidersMock({
      useOrganization: () => ({ organization: { address: '0x00000000000000000000000000000000000000AA' } }),
    })
    members.check.mockImplementation(async ({ members: sent }) =>
      checked(sent.map(() => ({ status: 'unchanged', memberId: 'member-1', uncompared: ['password'] })))
    )
    const user = userEvent.setup()
    renderWizard()
    await upload(user, 'Name;Email;Password\nAnna;anna@example.org;Secret123\n')
    await waitFor(() => expect(members.check).toHaveBeenCalledTimes(1))

    const submit = await screen.findByRole('button', { name: 'Import the mobile or password of 1 member' })
    expect(submit).toBeEnabled()
    await user.click(submit)
    await waitFor(() =>
      expect(members.mutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          members: [expect.objectContaining({ email: 'anna@example.org', password: expect.any(String) })],
        })
      )
    )
  })

  it('does not judge the kept row a duplicate again when the file is checked again', async () => {
    // The server marks a later copy of a row in the same request as a duplicate
    members.check.mockImplementation(async ({ members: sent }) =>
      checked(
        sent.map((_, index) =>
          sent.length > 1 && index === 1 ? { status: 'review', reason: 'duplicateInFile' } : { status: 'new' }
        )
      )
    )
    const user = userEvent.setup()
    renderWizard()
    await upload(user, 'Name;Email\nAnna;same@example.org\nAnna;same@example.org\n')
    await screen.findByText(/^We recognised all 2 columns/)

    await user.click(await screen.findByRole('button', { name: 'Keep this one, row 3' }))
    await waitFor(() => expect(members.check).toHaveBeenCalledTimes(1))
    await user.click(await screen.findByRole('button', { name: 'Back' }))
    await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))

    await waitFor(() => expect(members.check).toHaveBeenCalledTimes(2))
    expect(members.check).toHaveBeenLastCalledWith({ members: [{ name: 'Anna', email: 'same@example.org' }] })
    expect(await screen.findByRole('button', { name: 'Import 1 new member' })).toBeEnabled()
  })

  it('offers a retry when the check fails, and checks the file again', async () => {
    members.check.mockRejectedValueOnce(new Error('offline'))
    const user = userEvent.setup()
    renderWizard()
    await upload(user)
    await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))

    expect(await screen.findByText('The file could not be checked.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByText(/1 to fix here · 0 kept in Members for later/)).toBeInTheDocument()
    expect(members.check).toHaveBeenCalledTimes(2)
  })

  it('offers a retry when hashing the passwords fails before the full check', async () => {
    vi.mocked(hashMemberPasswords).mockRejectedValueOnce(new Error('no crypto'))
    const user = userEvent.setup()
    renderWizard()
    await upload(user)
    await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))

    expect(await screen.findByText('The file could not be checked.')).toBeInTheDocument()
    expect(members.check).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Try again' }))

    await waitFor(() => expect(members.check).toHaveBeenCalledTimes(1))
    expect(await screen.findByText(/1 to fix here · 0 kept in Members for later/)).toBeInTheDocument()
  })

  it('shows the check error when hashing the password of a fixed row fails', async () => {
    const user = userEvent.setup()
    renderWizard()
    await upload(user)
    await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
    await waitFor(() => expect(members.check).toHaveBeenCalledTimes(1))

    const email = await screen.findByRole('textbox', { name: 'Email' })
    await user.clear(email)
    await user.type(email, 'pere@example.org')
    vi.mocked(hashMemberPasswords).mockRejectedValueOnce(new Error('no crypto'))
    await user.click(screen.getByRole('button', { name: 'Save the fix' }))

    expect(await screen.findByText('The file could not be checked.')).toBeInTheDocument()
    expect(members.check).toHaveBeenCalledTimes(1)
  })

  it('imports the rows the check sends as upserts, without their ids and without the values they are left without', async () => {
    setReactProvidersMock({
      useOrganization: () => ({ organization: { address: '0x00000000000000000000000000000000000000AA' } }),
    })
    members.check.mockImplementation(async ({ members: sent }) =>
      checked(
        sent.map((member) =>
          member.name === 'Anna'
            ? { status: 'changed', memberId: 'member-1', changes: [{ field: 'name', from: 'Ana' }] }
            : { status: 'new' }
        )
      )
    )
    const user = userEvent.setup()
    renderWizard()
    await upload(
      user,
      'Nombre;Correo electrónico;Teléfono;Nº colegiado;Quota 2026\nAnna;anna@example.org;612 345 678;00123;Sí\nPere;pere@;;00124;No\nJoan;joan@;;00125;No\n'
    )
    await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))

    // Pere's email is left out, Joan is not imported at all
    await user.click((await screen.findAllByRole('button', { name: 'Import it without email' }))[0])
    await user.click((await screen.findAllByRole('button', { name: 'Don’t import it' }))[1])
    await user.click(await screen.findByRole('button', { name: 'Import 1 new member and update 1' }))

    await waitFor(() => expect(members.mutateAsync).toHaveBeenCalledTimes(1))
    expect(members.mutateAsync).toHaveBeenCalledWith({
      members: [
        { name: 'Anna', email: 'anna@example.org', phone: '612345678', memberNumber: '00123' },
        { name: 'Pere', memberNumber: '00124' },
      ],
      source: { name: 'colegiados.csv' },
    })
    expect(localStorage.getItem('memberbaseImportJobId:0xabc')).toBe('job-1')
    expect(await screen.findByRole('heading', { name: 'Importing the members' })).toBeInTheDocument()
  })

  it('drops the answer of a check that was superseded by a newer run of the file', async () => {
    const older = deferred<ReturnType<typeof checked>>()
    members.check.mockImplementationOnce(() => older.promise)
    const user = userEvent.setup()
    renderWizard()
    await upload(user)
    await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
    await waitFor(() => expect(members.check).toHaveBeenCalledTimes(1))

    // Back and on again while the first check is still out: the second run answers, the first comes late
    await user.click(screen.getByRole('button', { name: 'Back' }))
    await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
    await importWithoutEmail(user)
    await screen.findByRole('button', { name: 'Import 2 new members' })

    older.resolve(
      checked([
        { status: 'changed', memberId: 'member-1' },
        { status: 'changed', memberId: 'member-2' },
      ])
    )
    await flush()
    expect(screen.getByRole('button', { name: 'Import 2 new members' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /and update/ })).toBeNull()
  })

  describe('labels', () => {
    const socis = { id: 'l1', name: 'Socis', membersCount: 0, createdAt: '', updatedAt: '' }

    it('does not count a member whose only change is a label as an update, with the labels sent to the check', async () => {
      members.labels = [socis]
      members.check.mockImplementation(async ({ members: sent }) =>
        checked(sent.map(() => ({ status: 'changed', memberId: 'member-1', newLabels: ['l1'] })))
      )
      const user = userEvent.setup()
      renderWizard()
      await upload(user, 'Name;Email\nAnna;anna@example.org\n')

      expect(await screen.findByRole('button', { name: 'Nothing to import' })).toBeInTheDocument()
      expect(members.check).toHaveBeenLastCalledWith(expect.objectContaining({ labels: ['l1'] }))
      expect(screen.queryByRole('button', { name: /update/ })).toBeNull()
    })

    // Anna is a member already (with the label, when `labelled`), Pere is new
    const annaChanged = (labelled: boolean) =>
      members.check.mockImplementation(async ({ members: sent }) =>
        checked(
          sent.map((member) =>
            member.name === 'Anna'
              ? {
                  status: 'changed',
                  memberId: 'member-1',
                  changes: [{ field: 'name', from: 'Ana' }],
                  ...(labelled ? { newLabels: ['l1'] } : {}),
                }
              : { status: 'new' }
          )
        )
      )

    it('says which labels the import put on how many members, and links to each one alone', async () => {
      members.labels = [socis]
      members.job = { jobId: 'job-1', status: 'completed', result: { added: 2, total: 2, progress: 100 }, errors: [] }
      const user = userEvent.setup()
      renderWizard()
      await upload(user)
      await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
      await importWithoutEmail(user)
      await openLabelsBox(user)
      await user.click(await screen.findByRole('checkbox', { name: 'Socis' }))
      await user.click(await screen.findByRole('checkbox', { name: 'A new one' }))
      await user.type(screen.getByRole('textbox', { name: 'Name of the new label' }), 'Lectores')
      await user.click(await screen.findByRole('button', { name: 'Import 2 new members and label 2 members' }))

      expect(
        await screen.findByText('Labels: we added “Socis” to 2 members and “Lectores” (new) to 2 members.')
      ).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Show the members with “Socis”' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Show the members with the labels/ })).not.toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Show the members with “Lectores”' }))
      expect(await screen.findByText('?labels=new-Lectores')).toBeInTheDocument()
    })

    it('creates the label a column names before the import, and sends its id to each member', async () => {
      const user = userEvent.setup()
      renderWizard()
      await upload(user)
      await user.click(await screen.findByRole('button', { name: 'Show it' }))
      await user.click(screen.getByRole('combobox', { name: 'Quota 2026' }))
      await user.click(await screen.findByRole('option', { name: 'Labels (you pick the values)' }))
      await user.click(screen.getByRole('checkbox', { name: 'Sí' }))
      await user.click(screen.getByRole('button', { name: 'Continue: check the members' }))

      await importWithoutEmail(user)
      await user.click(await screen.findByRole('button', { name: 'Import 2 new members and label 1 member' }))

      expect(members.createLabel).toHaveBeenCalledTimes(1)
      expect(members.createLabel).toHaveBeenCalledWith('Sí')
      expect(members.mutateAsync).toHaveBeenCalledWith({
        members: [
          { name: 'Anna', email: 'anna@example.org', phone: '612345678', memberNumber: '00123', labels: ['new-Sí'] },
          { name: 'Pere', memberNumber: '00124' },
        ],
        source: { name: 'colegiados.csv' },
      })
    })

    it('stops the import when a label cannot be created, and says why', async () => {
      members.createLabel.mockRejectedValue(
        new ApiError(
          { error: 'raw backend message', code: ErrorCode.MaxLabelsReached },
          new Response(null, { status: 409 })
        )
      )
      const user = userEvent.setup()
      renderWizard()
      await upload(user)
      await user.click(await screen.findByRole('button', { name: 'Show it' }))
      await user.click(screen.getByRole('combobox', { name: 'Quota 2026' }))
      await user.click(await screen.findByRole('option', { name: 'Labels (you pick the values)' }))
      await user.click(screen.getByRole('checkbox', { name: 'Sí' }))
      await user.click(screen.getByRole('button', { name: 'Continue: check the members' }))

      await importWithoutEmail(user)
      await user.click(await screen.findByRole('button', { name: 'Import 2 new members and label 1 member' }))

      expect(
        await screen.findByText('You have reached the limit of labels. Delete one to create another.')
      ).toBeInTheDocument()
      expect(members.mutateAsync).not.toHaveBeenCalled()
    })

    it('sends a label of the box to every member, and to the check, when it goes to everyone in the file', async () => {
      members.labels = [socis]
      annaChanged(true)
      const user = userEvent.setup()
      renderWizard()
      await upload(user)
      await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
      await importWithoutEmail(user)

      await openLabelsBox(user)
      await user.click(await screen.findByRole('checkbox', { name: 'Socis' }))
      await waitFor(() => expect(members.check).toHaveBeenLastCalledWith(expect.objectContaining({ labels: ['l1'] })))
      await user.click(
        screen.getByRole('radio', { name: 'All 2 in the file: the new ones and the ones you already have' })
      )
      await user.click(await screen.findByRole('button', { name: 'Import 1 new member, update 1 and label 2' }))

      expect(members.mutateAsync).toHaveBeenCalledWith({
        members: [
          { name: 'Anna', email: 'anna@example.org', phone: '612345678', memberNumber: '00123' },
          { name: 'Pere', memberNumber: '00124' },
        ],
        labels: ['l1'],
        source: { name: 'colegiados.csv' },
      })
    })

    it('sends a label of the box only to the new members, by default', async () => {
      members.labels = [socis]
      annaChanged(true)
      const user = userEvent.setup()
      renderWizard()
      await upload(user)
      await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
      await importWithoutEmail(user)

      await openLabelsBox(user)
      await user.click(await screen.findByRole('checkbox', { name: 'Socis' }))
      await waitFor(() => expect(members.check).toHaveBeenLastCalledWith(expect.objectContaining({ labels: ['l1'] })))
      await user.click(await screen.findByRole('button', { name: 'Import 1 new member, update 1 and label 1' }))

      expect(members.mutateAsync).toHaveBeenCalledWith({
        members: [
          { name: 'Anna', email: 'anna@example.org', phone: '612345678', memberNumber: '00123' },
          { name: 'Pere', memberNumber: '00124', labels: ['l1'] },
        ],
        source: { name: 'colegiados.csv' },
      })
    })

    it('keeps the labels box and its focus when a label is ticked, and checks nothing again', async () => {
      members.labels = [socis]
      annaChanged(true)
      const user = userEvent.setup()
      renderWizard()
      await upload(user)
      await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
      await importWithoutEmail(user)

      await openLabelsBox(user)
      const box = await screen.findByRole('checkbox', { name: 'Socis' })
      const checks = members.check.mock.calls.length
      await user.click(box)

      expect(screen.getByRole('checkbox', { name: 'Socis' })).toBe(box)
      expect(box).toHaveFocus()
      expect(screen.getByRole('checkbox', { name: 'Socis' })).toBeChecked()
      expect(members.check).toHaveBeenCalledTimes(checks)
    })

    it('imports a file whose members only gain a label, which the check marks as changed', async () => {
      members.labels = [socis]
      members.check.mockImplementation(async ({ members: sent }) =>
        checked(sent.map((_, index) => ({ status: 'changed', memberId: `member-${index}`, newLabels: ['l1'] })))
      )
      const user = userEvent.setup()
      renderWizard()
      await upload(
        user,
        'Nombre;Correo electrónico;Nº colegiado\nAnna;anna@example.org;00123\nPere;pere@example.org;00124'
      )
      // Every column is known, so the file goes straight to the check
      expect(await screen.findByRole('button', { name: 'Nothing to import' })).toBeInTheDocument()

      await openLabelsBox(user)
      await user.click(await screen.findByRole('checkbox', { name: 'Socis' }))
      await user.click(await screen.findByRole('button', { name: 'Label 2 members' }))

      expect(members.mutateAsync).toHaveBeenCalledWith({
        members: [
          { name: 'Anna', email: 'anna@example.org', memberNumber: '00123' },
          { name: 'Pere', email: 'pere@example.org', memberNumber: '00124' },
        ],
        labels: ['l1'],
        source: { name: 'colegiados.csv' },
      })
    })

    it('sends the id of an existing label a column value names, without creating it', async () => {
      members.labels = [socis]
      const user = userEvent.setup()
      renderWizard()
      await upload(
        user,
        'Nombre;Correo electrónico;Nº colegiado;Grupo\nAnna;anna@example.org;00123;Socis\nPere;pere@example.org;00124;Junta'
      )
      await user.click(await screen.findByRole('button', { name: 'Show it' }))
      await user.click(screen.getByRole('combobox', { name: 'Grupo' }))
      await user.click(await screen.findByRole('option', { name: 'Labels (you pick the values)' }))
      await user.click(screen.getByRole('checkbox', { name: 'Socis' }))
      await user.click(screen.getByRole('checkbox', { name: 'Junta' }))
      await user.click(screen.getByRole('button', { name: 'Continue: check the members' }))
      await user.click(await screen.findByRole('button', { name: 'Import 2 new members and label 2 members' }))

      expect(members.createLabel).toHaveBeenCalledTimes(1)
      expect(members.createLabel).toHaveBeenCalledWith('Junta')
      expect(members.mutateAsync).toHaveBeenCalledWith({
        members: [
          { name: 'Anna', email: 'anna@example.org', memberNumber: '00123', labels: ['l1'] },
          { name: 'Pere', email: 'pere@example.org', memberNumber: '00124', labels: ['new-Junta'] },
        ],
        source: { name: 'colegiados.csv' },
      })
    })

    const createLabelOnSave = () =>
      members.createLabel.mockImplementation(async (name: string) => {
        const created = { id: `new-${name}`, name, membersCount: 0, createdAt: '', updatedAt: '' }
        members.labels = [...members.labels, created]
        return created
      })

    it('keeps the label ticked, and does not create it again, when the import may have started', async () => {
      createLabelOnSave()
      members.mutateAsync.mockRejectedValueOnce(new Error('connection lost'))
      const user = userEvent.setup()
      renderWizard()
      await upload(user)
      await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
      await importWithoutEmail(user)
      await openLabelsBox(user)
      await user.click(await screen.findByRole('checkbox', { name: 'A new one' }))
      await user.type(screen.getByRole('textbox', { name: 'Name of the new label' }), 'Lectores')

      await user.click(await screen.findByRole('button', { name: 'Import 2 new members and label 2 members' }))
      expect(await screen.findByText('We could not confirm that the import started')).toBeInTheDocument()
      expect(members.deleteLabel).not.toHaveBeenCalled()
      await waitFor(() =>
        expect(members.check).toHaveBeenLastCalledWith(expect.objectContaining({ labels: ['new-Lectores'] }))
      )
      await user.click(await screen.findByRole('button', { name: 'Import 2 new members and label 2 members' }))

      expect(members.createLabel).toHaveBeenCalledTimes(1)
      expect(members.mutateAsync).toHaveBeenCalledTimes(2)
      expect(members.mutateAsync).toHaveBeenLastCalledWith(
        expect.objectContaining({
          members: [
            {
              name: 'Anna',
              email: 'anna@example.org',
              phone: '612345678',
              memberNumber: '00123',
              labels: ['new-Lectores'],
            },
            { name: 'Pere', memberNumber: '00124', labels: ['new-Lectores'] },
          ],
        })
      )
    })

    it('deletes the label a refused import created, and creates it again on the retry', async () => {
      createLabelOnSave()
      members.mutateAsync.mockRejectedValueOnce(new ApiError({ error: 'refused' }, new Response(null, { status: 409 })))
      const user = userEvent.setup()
      renderWizard()
      await upload(user)
      await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
      await importWithoutEmail(user)
      await openLabelsBox(user)
      await user.click(await screen.findByRole('checkbox', { name: 'A new one' }))
      await user.type(screen.getByRole('textbox', { name: 'Name of the new label' }), 'Lectores')

      await user.click(await screen.findByRole('button', { name: 'Import 2 new members and label 2 members' }))
      await waitFor(() => expect(members.deleteLabel).toHaveBeenCalledWith('new-Lectores'))
      await user.click(await screen.findByRole('button', { name: 'Import 2 new members and label 2 members' }))

      expect(members.createLabel).toHaveBeenCalledTimes(2)
      expect(members.mutateAsync).toHaveBeenLastCalledWith(
        expect.objectContaining({
          members: expect.arrayContaining([expect.objectContaining({ labels: ['new-Lectores'] })]),
        })
      )
    })

    it('deletes the label of an import the backend refused with a code, even when the status is 5xx', async () => {
      createLabelOnSave()
      members.mutateAsync.mockRejectedValueOnce(
        new ApiError({ error: 'busy', code: 50302 }, new Response(null, { status: 503 }))
      )
      const user = userEvent.setup()
      renderWizard()
      await upload(user)
      await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
      await importWithoutEmail(user)
      await openLabelsBox(user)
      await user.click(await screen.findByRole('checkbox', { name: 'A new one' }))
      await user.type(screen.getByRole('textbox', { name: 'Name of the new label' }), 'Lectores')
      await user.click(await screen.findByRole('button', { name: 'Import 2 new members and label 2 members' }))

      await waitFor(() => expect(members.deleteLabel).toHaveBeenCalledWith('new-Lectores'))
      expect(await screen.findByText('The import couldn’t start')).toBeInTheDocument()
    })

    it('deletes the label of an import that failed before its request was sent', async () => {
      createLabelOnSave()
      const user = userEvent.setup()
      renderWizard()
      await upload(user)
      await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
      await importWithoutEmail(user)
      await openLabelsBox(user)
      await user.click(await screen.findByRole('checkbox', { name: 'A new one' }))
      await user.type(screen.getByRole('textbox', { name: 'Name of the new label' }), 'Lectores')
      // The submit's own hashing is the one that fails: the import is never sent
      vi.mocked(hashMemberPasswords).mockRejectedValueOnce(new Error('no crypto'))
      await user.click(await screen.findByRole('button', { name: 'Import 2 new members and label 2 members' }))

      await waitFor(() => expect(members.deleteLabel).toHaveBeenCalledWith('new-Lectores'))
      expect(members.mutateAsync).not.toHaveBeenCalled()
    })

    it('deletes the labels created before one that cannot be created', async () => {
      members.createLabel.mockImplementation(async (name: string) => {
        if (name === 'Junta')
          throw new ApiError(
            { error: 'raw backend message', code: ErrorCode.MaxLabelsReached },
            new Response(null, { status: 409 })
          )
        return { id: `new-${name}`, name, membersCount: 0, createdAt: '', updatedAt: '' }
      })
      const user = userEvent.setup()
      renderWizard()
      await upload(
        user,
        'Nombre;Correo electrónico;Nº colegiado;Grupo\nAnna;anna@example.org;00123;Socis\nPere;pere@example.org;00124;Junta'
      )
      await user.click(await screen.findByRole('button', { name: 'Show it' }))
      await user.click(screen.getByRole('combobox', { name: 'Grupo' }))
      await user.click(await screen.findByRole('option', { name: 'Labels (you pick the values)' }))
      await user.click(screen.getByRole('checkbox', { name: 'Socis' }))
      await user.click(screen.getByRole('checkbox', { name: 'Junta' }))
      await user.click(screen.getByRole('button', { name: 'Continue: check the members' }))
      await user.click(await screen.findByRole('button', { name: 'Import 2 new members and label 2 members' }))

      expect(
        await screen.findByText('You have reached the limit of labels. Delete one to create another.')
      ).toBeInTheDocument()
      expect(members.deleteLabel).toHaveBeenCalledTimes(1)
      expect(members.deleteLabel).toHaveBeenCalledWith('new-Socis')
      expect(members.mutateAsync).not.toHaveBeenCalled()
    })

    it('says another import is running when the server refuses the import with 40914', async () => {
      createLabelOnSave()
      members.mutateAsync.mockRejectedValueOnce(
        new ApiError(
          { error: 'raw backend message', code: ErrorCode.ImportInProgress },
          new Response(null, { status: 409 })
        )
      )
      const user = userEvent.setup()
      renderWizard()
      await upload(user)
      await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
      await importWithoutEmail(user)
      await openLabelsBox(user)
      await user.click(await screen.findByRole('checkbox', { name: 'A new one' }))
      await user.type(screen.getByRole('textbox', { name: 'Name of the new label' }), 'Lectores')
      await user.click(await screen.findByRole('button', { name: 'Import 2 new members and label 2 members' }))

      expect(await screen.findByText('Another import is still running. Try again when it ends.')).toBeInTheDocument()
      expect(screen.queryByText('raw backend message')).toBeNull()
    })

    // A file whose two rows both carry Junta, with Junta picked in the labels column and Lectores typed in the box
    const junta = async (user: ReturnType<typeof userEvent.setup>) => {
      await upload(
        user,
        'Nombre;Correo electrónico;Nº colegiado;Grupo\nAnna;anna@example.org;00123;Junta\nPere;pere@example.org;00124;Junta'
      )
      await user.click(await screen.findByRole('button', { name: 'Show it' }))
      await user.click(screen.getByRole('combobox', { name: 'Grupo' }))
      await user.click(await screen.findByRole('option', { name: 'Labels (you pick the values)' }))
      await user.click(screen.getByRole('checkbox', { name: 'Junta' }))
      await user.click(screen.getByRole('button', { name: 'Continue: check the members' }))
      await openLabelsBox(user)
      await user.click(await screen.findByRole('checkbox', { name: 'A new one' }))
      await user.type(screen.getByRole('textbox', { name: 'Name of the new label' }), 'Lectores')
    }

    it('says the import may have started, and deletes nothing, when a proxy answers 504 without a backend code', async () => {
      createLabelOnSave()
      members.mutateAsync.mockRejectedValueOnce(
        new ApiError({ error: 'The service is temporarily unavailable.' }, new Response(null, { status: 504 }))
      )
      const user = userEvent.setup()
      renderWizard()
      await upload(user)
      await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
      await importWithoutEmail(user)
      await openLabelsBox(user)
      await user.click(await screen.findByRole('checkbox', { name: 'A new one' }))
      await user.type(screen.getByRole('textbox', { name: 'Name of the new label' }), 'Lectores')
      await user.click(await screen.findByRole('button', { name: 'Import 2 new members and label 2 members' }))

      expect(await screen.findByText('We could not confirm that the import started')).toBeInTheDocument()
      expect(members.deleteLabel).not.toHaveBeenCalled()
    })

    it('deletes the box label and the column label of a refused import, and types only the box label again', async () => {
      createLabelOnSave()
      members.mutateAsync.mockRejectedValueOnce(new ApiError({ error: 'refused' }, new Response(null, { status: 409 })))
      const user = userEvent.setup()
      renderWizard()
      await junta(user)
      await user.click(await screen.findByRole('button', { name: 'Import 2 new members and label 2 members' }))

      await waitFor(() => expect(members.deleteLabel).toHaveBeenCalledTimes(2))
      expect(members.deleteLabel).toHaveBeenCalledWith('new-Junta')
      expect(members.deleteLabel).toHaveBeenCalledWith('new-Lectores')
      expect(screen.getByRole('textbox', { name: 'Name of the new label' })).toHaveValue('Lectores')
      await waitFor(() => expect(members.check).toHaveBeenCalled())
      const { labels } = members.check.mock.lastCall?.[0] ?? {}
      expect(labels ?? []).not.toContain('new-Junta')
      expect(labels ?? []).not.toContain('new-Lectores')
    })

    it('keeps a label ticked when its delete is refused, so the retry uses it', async () => {
      createLabelOnSave()
      members.deleteLabel.mockImplementation(async (id: string) => {
        if (id === 'new-Junta') throw new Error('delete refused')
        members.labels = members.labels.filter((label) => label.id !== id)
        return { removedFrom: 0 }
      })
      members.mutateAsync.mockRejectedValueOnce(new ApiError({ error: 'refused' }, new Response(null, { status: 409 })))
      const user = userEvent.setup()
      renderWizard()
      await junta(user)
      await user.click(await screen.findByRole('button', { name: 'Import 2 new members and label 2 members' }))

      await waitFor(() => expect(members.deleteLabel).toHaveBeenCalledTimes(2))
      await user.click(await screen.findByRole('button', { name: 'Import 2 new members and label 2 members' }))

      expect(members.createLabel.mock.calls.filter(([name]) => name === 'Junta')).toHaveLength(1)
      expect(members.createLabel.mock.calls.filter(([name]) => name === 'Lectores')).toHaveLength(2)
      expect(members.mutateAsync.mock.lastCall?.[0].members[0].labels).toContain('new-Junta')
    })

    it('says the labels must be fixed, and keeps the import waiting, when the new name is taken', async () => {
      members.labels = [socis]
      const user = userEvent.setup()
      renderWizard()
      await upload(user)
      await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
      await importWithoutEmail(user)
      await openLabelsBox(user)
      await user.click(await screen.findByRole('checkbox', { name: 'A new one' }))
      await user.type(screen.getByRole('textbox', { name: 'Name of the new label' }), 'Socis')

      expect(await screen.findByText('Fix the labels above to import.')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Import 2 new members and label 2 members' })).toHaveAttribute(
        'aria-disabled',
        'true'
      )
    })

    it('forgets the labels ticked for a file when another file is chosen', async () => {
      members.labels = [socis]
      const user = userEvent.setup()
      renderWizard()
      await upload(user)
      await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
      await importWithoutEmail(user)
      await openLabelsBox(user)
      await user.click(await screen.findByRole('checkbox', { name: 'Socis' }))

      await user.click(screen.getByRole('button', { name: 'Choose another file' }))
      await upload(user)
      await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
      await importWithoutEmail(user)

      await openLabelsBox(user)
      expect(await screen.findByRole('checkbox', { name: 'Socis' })).not.toBeChecked()
    })

    it('does not check the file again while a label created at submit is imported', async () => {
      members.createLabel.mockImplementation(async (name: string) => {
        const created = { id: `new-${name}`, name, membersCount: 0, createdAt: '', updatedAt: '' }
        members.labels = [...members.labels, created]
        return created
      })
      const user = userEvent.setup()
      renderWizard()
      await upload(user)
      await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
      await importWithoutEmail(user)
      await openLabelsBox(user)
      await user.click(await screen.findByRole('checkbox', { name: 'A new one' }))
      await user.type(screen.getByRole('textbox', { name: 'Name of the new label' }), 'Lectores')
      const checks = members.check.mock.calls.length

      await user.click(await screen.findByRole('button', { name: 'Import 2 new members and label 2 members' }))

      expect(await screen.findByRole('heading', { name: 'Importing the members' })).toBeInTheDocument()
      expect(members.createLabel).toHaveBeenCalledTimes(1)
      expect(members.check).toHaveBeenCalledTimes(checks)
    })

    it('starts a new check for a fix saved while a quiet check is in flight, and drops the older answer', async () => {
      // The quiet check for the label (the second request) is held back until the fix has been checked
      const stale = deferred<ReturnType<typeof checked>>()
      members.check.mockImplementation(async ({ members: sent }) => {
        if (members.check.mock.calls.length === 2) return stale.promise
        return checked(sent.map(() => ({ status: 'new' })))
      })
      const user = userEvent.setup()
      renderWizard()
      await upload(user)
      await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
      await waitFor(() => expect(members.check).toHaveBeenCalledTimes(1))
      // A label appears while the review is open: the rows are checked again for it
      members.labels = [socis]
      await openLabelsBox(user)
      await user.click(await screen.findByRole('checkbox', { name: 'A new one' }))
      await waitFor(() => expect(members.check).toHaveBeenCalledTimes(2))

      const email = await screen.findByRole('textbox', { name: 'Email' })
      await user.clear(email)
      await user.type(email, 'pere@example.org')
      await user.click(screen.getByRole('button', { name: 'Save the fix' }))
      await waitFor(() => expect(members.check).toHaveBeenCalledTimes(3))

      // The held answer calls Anna a listed member's change: it comes late and must not replace the newer answer
      stale.resolve(checked([{ status: 'changed', memberId: 'stale-id', changes: [{ field: 'name', from: 'Old' }] }]))
      await flush()
      expect(await screen.findByRole('button', { name: 'Import 2 new members' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /update/ })).toBeNull()
    })
  })

  describe('the result and undo', () => {
    const finished = (result: Record<string, number>) => {
      members.job = { jobId: 'job-1', status: 'completed', result: { total: 5, progress: 100, ...result }, errors: [] }
    }
    const future = (ms = 3_600_000) => new Date(Date.now() + ms).toISOString()
    const record = (patch: Record<string, unknown> = {}) => ({
      id: 'import-1',
      jobId: 'job-1',
      status: 'completed',
      source: { name: 'colegiados.csv' },
      labels: [],
      total: 2,
      added: 2,
      updated: 0,
      unchanged: 0,
      review: 0,
      createdAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
      revertibleUntil: future(),
      revertedAt: null,
      revertJobId: null,
      ...patch,
    })

    it('makes showing the new members the main action, with no vote or second members button', async () => {
      finished({ added: 2, unchanged: 0, review: 1 })
      const user = userEvent.setup()
      renderWizard('/admin/memberbase/import')
      await importFile(user)

      expect(await screen.findByRole('button', { name: 'Show the 2 new members' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Go to Members' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Create a vote with everyone' })).toBeNull()
    })

    it('shows the figures that are not zero, the members now, and the links to them', async () => {
      finished({ added: 2, unchanged: 3, review: 1 })
      members.existing = 5
      const user = userEvent.setup()
      renderWizard()
      await importFile(user)

      expect(await screen.findByText('already the same')).toBeInTheDocument()
      expect(screen.getByText('to review')).toBeInTheDocument()
      expect(screen.queryByText('updated')).toBeNull()
      expect(screen.queryByText('not imported')).toBeNull()
      expect(screen.getByText(/You now have/).closest('p')).toHaveTextContent('You now have 5 members.')
      expect(screen.getByText('1 member is waiting in “To review”')).toBeInTheDocument()
      expect(
        screen.getByText('They have not been imported yet. You have 30 days to answer them, from Members.')
      ).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Review them now' }))
      expect(track).toHaveBeenCalledWith({ name: 'members_import_next_clicked', props: { next: 'review' } })
      expect(await screen.findByRole('heading', { name: 'Members' })).toBeInTheDocument()
    })

    it('says one member in the singular', async () => {
      finished({ added: 1 })
      members.existing = 1
      const user = userEvent.setup()
      renderWizard()
      await importFile(user)

      expect(await screen.findByText(/You now have/)).toHaveTextContent('You now have 1 member.')
    })

    it('shows the members now only once the count was fetched after the import', async () => {
      finished({ added: 2 })
      members.existing = 3
      members.countAt = 0
      const user = userEvent.setup()
      renderWizard()
      await importFile(user)

      expect(await screen.findByRole('heading', { name: 'Import done' })).toBeInTheDocument()
      expect(screen.queryByText(/You now have/)).toBeNull()
    })

    it('leaves out the links whose count is zero', async () => {
      finished({ added: 2 })
      const user = userEvent.setup()
      renderWizard()
      await importFile(user)

      await user.click(await screen.findByRole('button', { name: 'Show the 2 new members' }))
      expect(track).toHaveBeenCalledWith({ name: 'members_import_next_clicked', props: { next: 'new_members' } })
      expect(await screen.findByRole('heading', { name: 'Members' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Review them now' })).toBeNull()
      expect(screen.queryByText('to review')).toBeNull()
    })

    it('says a failed import changed nothing, and offers a retry and a way back', async () => {
      members.existing = 2
      // The count was fetched before the import, and a failed job refetches nothing
      members.countAt = 0
      members.job = { jobId: 'job-1', status: 'failed', result: { added: 0, total: 2, progress: 0 }, errors: [] }
      const user = userEvent.setup()
      renderWizard()
      await importFile(user)

      expect(await screen.findByRole('heading', { name: 'It could not be imported' })).toBeInTheDocument()
      expect(screen.getByText('Nothing has changed: you have the same 2 members as before.')).toBeInTheDocument()
      expect(screen.getByText('Your file and everything you chose are still here.')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Support' })).toBeInTheDocument()
      expect(screen.queryByText(/may already have been added/)).toBeNull()
      expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Back to members' })).toBeInTheDocument()
    })

    it('says a failed import is still being undone, and offers no retry until its rollback settles', async () => {
      members.countAt = 0
      members.record = record({ status: 'running' })
      members.job = {
        jobId: 'job-1',
        status: 'failed',
        result: { added: 0, total: 2, progress: 0 },
        errors: ['import failed and is being rolled back: E11000 duplicate key'],
      }
      const user = userEvent.setup()
      renderWizard()
      await importFile(user)

      expect(await screen.findByRole('heading', { name: 'It could not be imported' })).toBeInTheDocument()
      expect(screen.getByText(/^The import failed and is still being undone\./)).toBeInTheDocument()
      expect(screen.queryByText(/Nothing has changed/)).toBeNull()
      expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
      expect(screen.getByRole('button', { name: 'Back to members' })).toBeInTheDocument()
    })

    it('reads the final errors and offers a retry once the rollback settles', async () => {
      members.countAt = 0
      members.record = record({ status: 'running' })
      members.job = {
        jobId: 'job-1',
        status: 'failed',
        result: { added: 0, total: 2, progress: 0 },
        errors: ['import failed and is being rolled back: E11000 duplicate key'],
      }
      const user = userEvent.setup()
      renderWizard()
      await importFile(user)
      expect(await screen.findByText(/^The import failed and is still being undone\./)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()

      members.refetch.mockClear()
      members.record = record({ status: 'failed' })
      members.job = {
        jobId: 'job-1',
        status: 'failed',
        result: { added: 0, total: 2, progress: 0 },
        errors: ['import failed and was rolled back: E11000 duplicate key'],
      }
      act(() => recordListeners.forEach((listener) => listener()))

      expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument()
      expect(screen.queryByText(/still being undone/)).toBeNull()
      expect(members.refetch).toHaveBeenCalledTimes(1)
    })

    it('names the members a rollback left as they are, and does not say nothing changed', async () => {
      members.countAt = 0
      members.names = { '65f0a1': 'Ada Lovelace' }
      members.job = {
        jobId: 'job-1',
        status: 'failed',
        result: { added: 0, total: 2, progress: 0 },
        errors: [
          'import failed and was rolled back, except the members named in the errors, edited meanwhile: E11000',
          'member 65f0a1 was edited after the import, is signed for in an ongoing vote, or would duplicate a census voter, and was left as it is',
        ],
      }
      const user = userEvent.setup()
      renderWizard()
      await importFile(user)

      expect(await screen.findByRole('heading', { name: 'It could not be imported' })).toBeInTheDocument()
      expect(screen.getByText(/^The import failed and was rolled back, except these members\./)).toBeVisible()
      expect(screen.getByText('Ada Lovelace')).toHaveClass('ph-no-capture')
      expect(screen.queryByText(/65f0a1/)).toBeNull()
      expect(screen.queryByText(/Nothing has changed/)).toBeNull()
      expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    })

    it('counts the members a rollback left as they are when their names are not cached', async () => {
      members.countAt = 0
      members.job = {
        jobId: 'job-1',
        status: 'failed',
        result: { added: 0, total: 2, progress: 0 },
        errors: [
          'import failed and was rolled back, except the members named in the errors, edited meanwhile: E11000',
          'member 65f0a1 was edited after the import, is signed for in an ongoing vote, or would duplicate a census voter, and was left as it is',
        ],
      }
      const user = userEvent.setup()
      renderWizard()
      await importFile(user)

      expect(
        await screen.findByText(
          'The import failed and was rolled back, except 1 member. It was left as it is: it was edited after the import, is signed for in a vote, or duplicates a census voter.'
        )
      ).toBeInTheDocument()
      expect(screen.queryByText(/65f0a1/)).toBeNull()
    })

    it('says the labels it created before a failed import stay', async () => {
      members.countAt = 0
      members.createLabel.mockImplementation(async (name: string) => {
        const created = { id: `new-${name}`, name, membersCount: 0, createdAt: '', updatedAt: '' }
        members.labels = [...members.labels, created]
        return created
      })
      members.job = { jobId: 'job-1', status: 'failed', result: { added: 0, total: 2, progress: 0 }, errors: [] }
      const user = userEvent.setup()
      renderWizard()
      await upload(user)
      await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
      await importWithoutEmail(user)
      await openLabelsBox(user)
      await user.click(await screen.findByRole('checkbox', { name: 'A new one' }))
      await user.type(screen.getByRole('textbox', { name: 'Name of the new label' }), 'Lectores')
      await user.click(await screen.findByRole('button', { name: 'Import 2 new members and label 2 members' }))

      expect(await screen.findByRole('heading', { name: 'It could not be imported' })).toBeInTheDocument()
      expect(screen.getByText('The label “Lectores” was created before the import, and it stays.')).toBeInTheDocument()
      expect(screen.getByText(/^Nothing has changed: you have the same \d+ members? as before\.$/)).toBeInTheDocument()
    })

    it('shows the undo line until its window passes, and only for a completed import', async () => {
      finished({ added: 2 })
      members.record = record()
      const user = userEvent.setup()
      const first = renderWizard()
      await importFile(user)
      expect(await screen.findByText(/^Wrong file\? You can undo it until/)).toBeInTheDocument()
      first.unmount()

      members.record = record({ revertibleUntil: future(-1000) })
      renderWizard()
      await upload(user)
      await user.click(await screen.findByRole('button', { name: 'Continue: check the members' }))
      await importWithoutEmail(user)
      await user.click(screen.getByRole('button', { name: 'Import 2 new members' }))
      expect(await screen.findByRole('heading', { name: 'Import done' })).toBeInTheDocument()
      expect(screen.queryByText(/^Wrong file\?/)).toBeNull()
    })

    it('hides the undo line once the import is no longer completed', async () => {
      finished({ added: 2 })
      members.record = record({ status: 'reverted' })
      const user = userEvent.setup()
      renderWizard()
      await importFile(user)

      expect(await screen.findByRole('heading', { name: 'Import done' })).toBeInTheDocument()
      expect(screen.queryByText(/^Wrong file\?/)).toBeNull()
    })

    it('links an import that added no member to its view, while it can be undone', async () => {
      finished({ added: 0, updated: 2 })
      members.record = record({ added: 0, updated: 2 })
      const user = userEvent.setup()
      renderWizard()
      await importFile(user)

      await user.click(await screen.findByRole('button', { name: 'See this import in Members' }))
      expect(track).toHaveBeenCalledWith({ name: 'members_import_next_clicked', props: { next: 'import_view' } })
      expect(await screen.findByRole('heading', { name: 'Members' })).toBeInTheDocument()
      expect(screen.getByText('?import=import-1')).toBeInTheDocument()
    })

    it.each([
      ['it added members', { added: 2 }, record()],
      ['it has no undo window', { added: 0, updated: 2 }, record({ added: 0, updated: 2, revertibleUntil: null })],
      [
        'its undo window has closed',
        { added: 0, updated: 2 },
        record({ added: 0, updated: 2, revertibleUntil: future(-1000) }),
      ],
    ])('leaves out that link when %s', async (_, result, importRecord) => {
      finished(result)
      members.record = importRecord
      const user = userEvent.setup()
      renderWizard()
      await importFile(user)

      expect(await screen.findByRole('heading', { name: 'Import done' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'See this import in Members' })).toBeNull()
    })

    it('undoes the import after its confirmation, and then says so', async () => {
      finished({ added: 2 })
      members.record = record()
      members.existing = 3
      members.revertJob = { jobId: 'revert-1', status: 'completed', result: { removed: 2 }, errors: [] }
      const user = userEvent.setup()
      renderWizard()
      await importFile(user)

      await user.click(await screen.findByRole('button', { name: 'Undo this import' }))
      await user.click(await screen.findByRole('button', { name: 'Yes, undo it' }))
      expect(revert.mutate).toHaveBeenCalledWith('import-1')

      act(() => revert.set({ isPending: true }))
      expect(screen.getByRole('dialog')).toBeInTheDocument()
      act(() => revert.set({ isPending: false, data: { jobId: 'revert-1' } }))
      const undone = await screen.findByRole('heading', { name: 'Import undone' })
      await waitFor(() => expect(undone).toHaveFocus())
      expect(screen.getByText(/members again/).closest('p')).toHaveTextContent('You have 3 members again.')
      expect(screen.getByText('2 new members were removed.')).toBeInTheDocument()
      expect(screen.queryByText('One member got back the data it had.')).toBeNull()
      // Once undone, the page is the upload again: no steps, and the way back is named after it
      expect(screen.getByRole('heading', { level: 1, name: 'Add members' })).toBeInTheDocument()
      expect(screen.queryByRole('list', { name: 'Import steps' })).toBeNull()
      expect(screen.getByRole('button', { name: 'Back to “Add members”' })).toBeInTheDocument()
    })

    it.each([
      ['by name when every kept member is known', { m1: 'Ada Lovelace' }, /Ada Lovelace/],
      ['by count when a kept member is not known', {}, /1 member was left as it is/],
    ])('says the undo left members as they are, %s', async (_, names, expected) => {
      finished({ added: 2 })
      members.record = record()
      members.names = names
      members.revertJob = {
        jobId: 'revert-1',
        status: 'completed',
        result: { removed: 1 },
        errors: [
          'member m1 was edited after the import, is signed for in an ongoing vote, or would duplicate a census voter, and was left as it is',
        ],
      }
      const user = userEvent.setup()
      renderWizard()
      await importFile(user)

      await user.click(await screen.findByRole('button', { name: 'Undo this import' }))
      await user.click(await screen.findByRole('button', { name: 'Yes, undo it' }))
      act(() => revert.set({ isPending: false, data: { jobId: 'revert-1' } }))
      await screen.findByRole('heading', { name: 'Import undone' })
      expect(screen.getByText(expected)).toBeInTheDocument()
      if (Object.keys(names).length > 0)
        expect(screen.getByText(/Ada Lovelace/).closest('.ph-no-capture')).not.toBeNull()
    })

    const announced = () => document.querySelector('[role="status"]')
    const KEPT_NOTE =
      'member m1 was edited after the import, is signed for in an ongoing vote, or would duplicate a census voter, and was left as it is'
    const CENSUS_NOTE = 'question q1: could not load the process'

    // Undoes the import, with the undo job's errors and the record the test sets, and waits for the outcome
    const undoWith = async (job: { errors: string[] }) => {
      finished({ added: 2 })
      members.record = record()
      members.existing = 2
      members.names = { m1: 'Ada Lovelace' }
      members.revertJob = { jobId: 'revert-1', status: 'completed', result: { removed: 1 }, ...job }
      const user = userEvent.setup()
      renderWizard()
      await importFile(user)
      await user.click(await screen.findByRole('button', { name: 'Undo this import' }))
      await user.click(await screen.findByRole('button', { name: 'Yes, undo it' }))
      act(() => revert.set({ isPending: false, data: { jobId: 'revert-1' } }))
      await screen.findByRole('heading', { name: 'Import undone' })
    }

    it('announces an undo that kept members as not a clean success', async () => {
      await undoWith({ errors: [KEPT_NOTE] })

      expect(announced()).toHaveTextContent('Import undone, except for some members.')
    })

    it('says a census that could not be resized on the undo, and does not announce a clean undo', async () => {
      await undoWith({ errors: [CENSUS_NOTE] })

      expect(announced()).toHaveTextContent('Import undone, but some censuses could not be updated.')
      expect(screen.getByText('Some censuses could not be updated. Check your censuses.')).toBeInTheDocument()
      expect(screen.queryByText(/Ada Lovelace/)).toBeNull()
    })

    it('says both a kept member and a census that could not be resized', async () => {
      await undoWith({ errors: [KEPT_NOTE, CENSUS_NOTE] })

      expect(announced()).toHaveTextContent('Import undone, but some censuses could not be updated.')
      expect(screen.getByText(/Ada Lovelace/).closest('.ph-no-capture')).not.toBeNull()
      expect(screen.getByText('Some censuses could not be updated. Check your censuses.')).toBeInTheDocument()
    })

    it('does not claim the members were restored when the undo job cannot be read', async () => {
      finished({ added: 2 })
      members.record = record()
      members.existing = 2
      const user = userEvent.setup()
      renderWizard()
      await importFile(user)
      await user.click(await screen.findByRole('button', { name: 'Undo this import' }))
      await user.click(await screen.findByRole('button', { name: 'Yes, undo it' }))
      members.record = record({ status: 'reverted' })
      act(() => revert.set({ isPending: false, error: new Error('network down') }))

      expect(await screen.findByRole('heading', { name: 'Import undone' })).toBeInTheDocument()
      await waitFor(() =>
        expect(announced()).toHaveTextContent(
          'The import was undone, but we couldn’t check whether every member was. Check your members.'
        )
      )
      expect(announced()).not.toHaveTextContent(/^Import undone\.$/)
    })

    it('says one member in the singular after an undo', async () => {
      finished({ added: 2 })
      members.record = record()
      members.existing = 1
      members.revertJob = { jobId: 'revert-1', status: 'completed', result: { removed: 1 }, errors: [] }
      const user = userEvent.setup()
      renderWizard()
      await importFile(user)

      await user.click(await screen.findByRole('button', { name: 'Undo this import' }))
      await user.click(await screen.findByRole('button', { name: 'Yes, undo it' }))
      act(() => revert.set({ isPending: false, data: { jobId: 'revert-1' } }))
      await screen.findByRole('heading', { name: 'Import undone' })
      expect(screen.getByText(/member again/).closest('p')).toHaveTextContent('You have 1 member again.')
    })

    it.each([
      [40913, { memberIds: ['m1', 'm2'] }, '2 members were edited since this import.', true],
      [40912, undefined, 'The time to undo this import has passed.', false],
      [40911, undefined, 'This import can no longer be undone.', false],
      [40173, undefined, 'A member this import added already has their ballot in a vote in progress.', true],
    ])('shows refusal %i in place and nothing else changes', async (code, data, message, stillUndoable) => {
      finished({ added: 2 })
      members.record = record()
      const user = userEvent.setup()
      renderWizard()
      await importFile(user)

      await user.click(await screen.findByRole('button', { name: 'Undo this import' }))
      await user.click(await screen.findByRole('button', { name: 'Yes, undo it' }))
      act(() => revert.set({ error: new ApiError({ error: 'refused', code, data }) }))

      expect(await screen.findByRole('alert')).toHaveTextContent('The import was not undone. Nothing changed.')
      expect(screen.getByRole('alert')).toHaveTextContent(message)
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      expect(screen.queryByText(/^Wrong file\?/) !== null).toBe(stillUndoable)
    })

    it('shows an undo the record reads as done after a lost response, once and without reopening the dialog', async () => {
      finished({ added: 2 })
      members.record = record()
      members.existing = 3
      const user = userEvent.setup()
      renderWizard()
      await importFile(user)

      await user.click(await screen.findByRole('button', { name: 'Undo this import' }, { timeout: 5000 }))
      await user.click(await screen.findByRole('button', { name: 'Yes, undo it' }, { timeout: 5000 }))
      members.record = record({ status: 'reverted' })
      act(() => revert.set({ error: new Error('network down') }))

      const undone = await screen.findByRole('heading', { name: 'Import undone' }, { timeout: 5000 })
      // The focus moves in an effect, after the heading is drawn
      await waitFor(() => expect(undone).toHaveFocus())
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(screen.queryByRole('alert')).toBeNull()
    })

    it('says it cannot tell whether the undo ran when the job poll gives up', async () => {
      finished({ added: 2 })
      members.record = record()
      members.revertLost = true
      const user = userEvent.setup()
      renderWizard()
      await importFile(user)

      act(() => revert.set({ data: { jobId: 'revert-1' } }))
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'We could not confirm whether this import was undone. Reload the page to see its current state.'
      )
    })

    it('retries a failed undo that the record says can be sent again', async () => {
      finished({ added: 2 })
      members.record = record({ status: 'revertFailed' })
      members.revertJob = { jobId: 'revert-1', status: 'failed', errors: [] }
      const user = userEvent.setup()
      renderWizard()
      await importFile(user)

      act(() => revert.set({ data: { jobId: 'revert-1' } }))
      await user.click(await screen.findByRole('button', { name: 'Try again' }))
      expect(revert.mutate).toHaveBeenCalledWith('import-1')
    })
  })
})
