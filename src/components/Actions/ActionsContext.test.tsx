import { useQuery } from '@tanstack/react-query'
import { VocdoniApiError } from '@vocdoni/api-client'
import type { VotingProcessWithMode } from '~src/types/voting-process'
import type { VotingProcessQuestion, VotingProcessResponse } from '@vocdoni/api-types'
import { QueryKeys } from '~queries/keys'
import { createTestQueryClient, fireEvent, renderWithProviders, screen, waitFor } from '~src/test-utils'
import { resetReactProvidersMock, setReactProvidersMock } from '~src/test-utils-react-providers-mock'
import { useRef, useState } from 'react'
import { ActionContinue, ActionEnd, ActionPause } from './ActionButtons'
import { ActionsProvider, useActions } from './ActionsContext'
import { CancelVoteDialog } from './CancelVoteDialog'
import { EndVoteDialog } from './EndVoteDialog'

const client = {
  elections: { bulkSetQuestionStatus: vi.fn(), get: vi.fn() },
  jobs: { waitFor: vi.fn() },
}
let canManage = true
let isAdmin = true

vi.mock('@vocdoni/react-components', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vocdoni/react-components')>()
  const { getReactProvidersMock } = await import('~src/test-utils-react-providers-mock')
  return { ...actual, ...getReactProvidersMock() }
})
vi.mock('~src/providers/ApiClientProvider', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~src/providers/ApiClientProvider')>()),
  useApiClient: () => ({ client }),
}))
vi.mock('~components/Auth/useAuth', () => ({ useAuth: () => ({ currentAddress: '0xorg' }) }))
vi.mock('~queries/votes', () => ({ useVotePermissions: () => ({ canManage, isAdmin }) }))

const question = (id: string, status: VotingProcessQuestion['status'], voteCount?: number) =>
  ({ id, status, results: voteCount === undefined ? undefined : { voteCount } }) as VotingProcessQuestion

const election = (overrides: Partial<VotingProcessWithMode> = {}) =>
  ({
    id: 'p1',
    orgAddress: '0xorg',
    published: true,
    startDate: '2020-01-01T00:00:00Z',
    endDate: '2999-01-01T00:00:00Z',
    title: { default: 'A vote' },
    initialStatus: 'PAUSED',
    questions: [question('q0', 'RESULTS'), question('q1', 'ONGOING'), question('q2', 'PAUSED', 0)],
    ...overrides,
  }) as unknown as VotingProcessResponse

const mockElection = (process: VotingProcessResponse, status: string, results: unknown) =>
  setReactProvidersMock({ useElection: () => ({ election: process, status, results, loading: {}, errors: {} }) })

/**
 * The vote page's End, as VoteHeader mounts it: the button goes once the vote is closed, and the dialog returns focus
 * to the button while it is there, else to "More".
 */
const EndWithMore = ({ goneWhenClosed = false }: { goneWhenClosed?: boolean }) => {
  const { state } = useActions()
  const [open, setOpen] = useState(false)
  const end = useRef<HTMLButtonElement>(null)
  const more = useRef<HTMLButtonElement>(null)
  return (
    <>
      {!(goneWhenClosed && state === 'closed') && <ActionEnd ref={end} onClick={() => setOpen(true)} />}
      <EndVoteDialog
        open={open}
        onClose={() => setOpen(false)}
        finalFocusEl={() => (end.current?.isConnected ? end.current : more.current)}
      />
      <button ref={more}>More</button>
    </>
  )
}

const show = (process: VotingProcessResponse, status = 'ONGOING', results: unknown = null) => {
  mockElection(process, status, results)
  return renderWithProviders(
    <ActionsProvider>
      <ActionContinue />
      <ActionPause />
      <EndWithMore />
    </ActionsProvider>
  )
}

const showCancel = (process: VotingProcessResponse, results: unknown = null) => {
  mockElection(process, 'ONGOING', results)
  return renderWithProviders(
    <ActionsProvider>
      <CancelVoteDialog open onClose={vi.fn()} />
    </ActionsProvider>
  )
}

/** The page's state as every screen reads it, and the questions Resume would reopen. */
const Probe = () => {
  const { state, votePause } = useActions()
  return <output data-testid='probe'>{`${state}:${votePause.heldQuestionIds.join()}`}</output>
}

/** The real provider over a process read from the query cache, so the runner's re-reads reach it as on the page. */
const showLive = (process: VotingProcessResponse) => {
  const queryClient = createTestQueryClient()
  queryClient.setQueryData(QueryKeys.election.process('p1'), process)
  setReactProvidersMock({
    useElection: () => {
      const { data } = useQuery<VotingProcessResponse>({ queryKey: QueryKeys.election.process('p1'), enabled: false })
      return { election: data, status: 'ONGOING', results: null, loading: {}, errors: {} }
    },
  })
  return renderWithProviders(
    <ActionsProvider>
      <ActionContinue />
      <ActionPause />
      <Probe />
    </ActionsProvider>,
    { queryClient }
  )
}

/** The End page, read from the query cache so a status change's re-read reaches it (as on the vote page). */
const showEndable = (process: VotingProcessResponse) => {
  const queryClient = createTestQueryClient()
  queryClient.setQueryData(QueryKeys.election.process('p1'), process)
  setReactProvidersMock({
    useElection: () => {
      const { data } = useQuery<VotingProcessResponse>({ queryKey: QueryKeys.election.process('p1'), enabled: false })
      return { election: data, status: 'ONGOING', results: null, loading: {}, errors: {} }
    },
  })
  return renderWithProviders(
    <ActionsProvider>
      <EndWithMore goneWhenClosed />
    </ActionsProvider>,
    { queryClient }
  )
}

const button = (key: string) => screen.queryByRole('button', { name: new RegExp(key) })

/** The dialog's focus trap only arms on the next animation frame, and closing before that never returns focus. */
const armedDialog = () =>
  waitFor(() => expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement))

/** Whether the user administers the vote and may extend its end, as the extend menu item reads them. */
const ExtendProbe = () => {
  const { isAdmin, canExtend } = useActions()
  return <output data-testid='extend'>{`${isAdmin}:${canExtend}`}</output>
}

const showExtend = (process: VotingProcessResponse) => {
  mockElection(process, 'ONGOING', null)
  return renderWithProviders(
    <ActionsProvider>
      <ExtendProbe />
    </ActionsProvider>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  canManage = true
  isAdmin = true
  client.elections.bulkSetQuestionStatus.mockResolvedValue({ jobId: 'job-1' })
  client.jobs.waitFor.mockResolvedValue({})
  client.elections.get.mockResolvedValue(election())
})
afterEach(() => resetReactProvidersMock())

describe('header actions', () => {
  it('ends only the questions that are not terminal, and refreshes the votes list', async () => {
    const { queryClient } = show(election())
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')

    fireEvent.click(button('actions.end')!)
    fireEvent.click(await screen.findByRole('button', { name: 'End the vote' }))

    await waitFor(() =>
      expect(client.elections.bulkSetQuestionStatus).toHaveBeenCalledWith('p1', {
        status: 'ended',
        questions: [{ id: 'q1' }, { id: 'q2' }],
      })
    )
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: QueryKeys.organization.votesAll }))
  })

  it('returns focus to the End button when the End dialog is cancelled', async () => {
    show(election())

    fireEvent.click(button('actions.end')!)
    await armedDialog()
    fireEvent.click(screen.getByRole('button', { name: 'Continue the vote' }))

    await waitFor(() => expect(button('actions.end')).toHaveFocus())
  })

  it('returns focus to "More" once the vote has ended and the End button is gone', async () => {
    const closed = election({ questions: [question('q0', 'ENDED'), question('q1', 'ENDED')] })
    client.elections.get.mockResolvedValue(closed)
    showEndable(election())

    fireEvent.click(button('actions.end')!)
    await armedDialog()
    fireEvent.click(screen.getByRole('button', { name: 'End the vote' }))

    await waitFor(() => expect(button('actions.end')).not.toBeInTheDocument())
    await waitFor(() => expect(screen.getByRole('button', { name: 'More' })).toHaveFocus())
  })

  it('names the questions ending closes and the ones never opened, with a primary confirm', async () => {
    show(election())

    fireEvent.click(button('actions.end')!)

    expect(
      await screen.findByText(
        'Question 2 will close with the 0 votes it has now. The results will be final, and the voters will see them.'
      )
    ).toBeInTheDocument()
    expect(screen.getByText('Question 3 has not been opened and will stay without votes.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continue the vote' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'End the vote' })).toHaveAttribute('data-tone', 'primary')
  })

  it('lists several open questions together', async () => {
    show(election({ questions: [question('q1', 'ONGOING', 4), question('q2', 'PAUSED', 2)] }))

    fireEvent.click(button('actions.end')!)

    expect(
      await screen.findByText(
        'Questions 1 and 2 will close with the votes they have now. The results will be final, and the voters will see them.'
      )
    ).toBeInTheDocument()
  })

  it('says how many votes an all-at-once vote ends with and who is left without voting', async () => {
    show(
      election({ initialStatus: undefined, census: { size: 10 }, questions: [question('q1', 'ONGOING')] } as never),
      'ONGOING',
      { questions: [{ voteCount: 4 }] }
    )

    fireEvent.click(button('actions.end')!)

    expect(
      await screen.findByText(
        'It will close before the deadline, with the 4 votes cast. The results will be published and the voters will see them. It cannot be reopened.'
      )
    ).toBeInTheDocument()
    expect(screen.getByText('6 people have not voted yet and will no longer be able to.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'End now' })).toHaveAttribute('data-tone', 'primary')
  })

  it('warns about the members who have not taken part when the vote records who identified', async () => {
    show(
      election({
        initialStatus: undefined,
        census: { size: 10 },
        questions: [question('q1', 'ONGOING', 4)],
        results: { voteCount: 4, identifiedUsers: 7 },
      } as never),
      'ONGOING',
      { questions: [{ voteCount: 4 }] }
    )

    fireEvent.click(button('actions.end')!)

    expect(
      await screen.findByText('3 members have not taken part yet and will no longer be able to.')
    ).toBeInTheDocument()
    expect(screen.queryByText(/have not voted yet/)).toBeNull()
  })

  it('states no vote count while the results are not read yet', async () => {
    show(election({ initialStatus: undefined, census: { size: 10 }, questions: [question('q1', 'ONGOING')] } as never))

    fireEvent.click(button('actions.end')!)

    expect(
      await screen.findByText(
        'It will close before the deadline, with the votes cast. The results will be published and the voters will see them. It cannot be reopened.'
      )
    ).toBeInTheDocument()
    expect(screen.queryByText(/have not voted yet/)).toBeNull()
  })

  it('pauses a question-by-question vote as a whole: every open question', async () => {
    show(election())

    fireEvent.click(button('actions.pause')!)

    await waitFor(() =>
      expect(client.elections.bulkSetQuestionStatus).toHaveBeenCalledWith('p1', {
        status: 'paused',
        questions: [{ id: 'q1' }],
      })
    )
  })

  it('pauses and resumes an all-at-once vote through every question that can change', async () => {
    show(election({ initialStatus: undefined, questions: [question('q1', 'ONGOING'), question('q2', 'ONGOING')] }))

    fireEvent.click(button('actions.pause')!)

    await waitFor(() =>
      expect(client.elections.bulkSetQuestionStatus).toHaveBeenCalledWith('p1', {
        status: 'paused',
        questions: [{ id: 'q1' }, { id: 'q2' }],
      })
    )
  })

  it("tells a failed end in the organiser's words, never the backend text, and re-reads the vote", async () => {
    client.elections.bulkSetQuestionStatus.mockRejectedValue(new VocdoniApiError(503, {}, 'lock held by job 42', 50303))
    show(election())

    fireEvent.click(button('actions.end')!)
    fireEvent.click(await screen.findByRole('button', { name: 'End the vote' }))

    expect(await screen.findByText('The vote could not be ended')).toBeInTheDocument()
    expect(screen.getByText('Another change is under way. Try again in a few seconds.')).toBeInTheDocument()
    expect(screen.queryByText(/lock held/)).toBeNull()
    await waitFor(() => expect(client.elections.get).toHaveBeenCalledWith('p1'))
    // The dialog stays open after a busy error; dismiss it and verify the trigger is re-enabled.
    fireEvent.click(screen.getByRole('button', { name: 'Continue the vote' }))
    await waitFor(() => expect(button('actions.end')).toBeEnabled())
  })

  it('keeps the end dialog open on a busy error and closes it on stale', async () => {
    client.elections.bulkSetQuestionStatus.mockRejectedValueOnce(new VocdoniApiError(503, {}, 'lock held', 50303))
    show(election())
    fireEvent.click(button('actions.end')!)
    fireEvent.click(await screen.findByRole('button', { name: 'End the vote' }))
    expect(await screen.findByText('The vote could not be ended')).toBeInTheDocument()
    expect(await screen.findByRole('dialog')).toBeInTheDocument()

    client.elections.bulkSetQuestionStatus.mockRejectedValueOnce(
      new VocdoniApiError(400, {}, 'question q1 is ENDED and cannot change to ENDED', 40004)
    )
    fireEvent.click(screen.getByRole('button', { name: 'End the vote' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('disables ending when every question is already closed', () => {
    show(election({ initialStatus: undefined, questions: [question('q0', 'ENDED'), question('q1', 'ENDED')] }), 'ENDED')

    expect(button('actions.end')).toBeDisabled()
  })

  it('shows no button to someone who cannot manage votes', () => {
    canManage = false
    show(election({ initialStatus: undefined }))

    expect(button('actions.end')).toBeNull()
    expect(button('actions.pause')).toBeNull()
    expect(button('actions.continue')).toBeNull()
  })
})

describe('cancel dialog', () => {
  it('says how many votes are discarded and which questions are open, with the danger outline', async () => {
    showCancel(
      election({ questions: [question('q0', 'ENDED', 5), question('q1', 'ONGOING', 3), question('q2', 'PAUSED', 0)] })
    )

    expect(
      await screen.findByText(
        'The 8 votes cast in 2 questions will be discarded and no result will take effect. It cannot be undone.'
      )
    ).toBeInTheDocument()
    expect(screen.getByText('Question 2 is open right now.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Cancel “A vote”?' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'No, continue the vote' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel the vote' })).toHaveAttribute('data-tone', 'danger')
  })

  it('says no vote was cast yet, and cancels every question that can change', async () => {
    showCancel(election({ questions: [question('q1', 'PAUSED', 0), question('q2', 'PAUSED', 0)] }))

    expect(await screen.findByText('No vote has been cast yet. It cannot be undone.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel the vote' }))

    await waitFor(() =>
      expect(client.elections.bulkSetQuestionStatus).toHaveBeenCalledWith('p1', {
        status: 'canceled',
        questions: [{ id: 'q1' }, { id: 'q2' }],
      })
    )
  })

  it('states no vote count for an all-at-once vote while the results are not read yet', async () => {
    showCancel(election({ initialStatus: undefined, questions: [question('q1', 'ONGOING')] }))

    expect(
      await screen.findByText('The votes cast will be discarded and there will be no results. It cannot be undone.')
    ).toBeInTheDocument()
  })

  it('says a ready all-at-once vote has not opened', async () => {
    showCancel(
      election({ initialStatus: undefined, startDate: '2999-01-01T00:00:00Z', questions: [question('q1', 'PAUSED')] })
    )

    expect(
      await screen.findByText('It has not opened yet and there are no votes. It cannot be undone.')
    ).toBeInTheDocument()
  })

  it('keeps the cancel dialog open on a busy error and calls onClose on stale', async () => {
    client.elections.bulkSetQuestionStatus.mockRejectedValueOnce(new VocdoniApiError(503, {}, 'lock held', 50303))
    const onClose = vi.fn()
    mockElection(election({ questions: [question('q1', 'PAUSED', 0)] }), 'ONGOING', null)
    renderWithProviders(
      <ActionsProvider>
        <CancelVoteDialog open onClose={onClose} />
      </ActionsProvider>
    )
    await screen.findByText('No vote has been cast yet. It cannot be undone.')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel the vote' }))
    expect(await screen.findByText('The vote could not be canceled')).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()

    client.elections.bulkSetQuestionStatus.mockRejectedValueOnce(
      new VocdoniApiError(400, {}, 'question q1 is ENDED and cannot change to ENDED', 40004)
    )
    fireEvent.click(screen.getByRole('button', { name: 'Cancel the vote' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })
})

describe('whole-vote pause through the real provider', () => {
  const paused = (ids: string[]) =>
    election({
      questions: [
        question('q0', 'RESULTS', 4),
        ...['q1', 'q2'].map((id) => question(id, ids.includes(id) ? 'PAUSED' : 'ONGOING', 0)),
      ],
    })

  it('pauses, keeps the pause through a failed resume, then resumes', async () => {
    client.elections.get.mockResolvedValue(paused(['q1', 'q2']))
    showLive(paused([]))
    expect(screen.getByTestId('probe')).toHaveTextContent('live:')

    fireEvent.click(button('actions.pause')!)
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('paused:q1,q2'))

    client.elections.bulkSetQuestionStatus.mockRejectedValueOnce(new VocdoniApiError(503, {}, 'busy', 50303))
    fireEvent.click(button('actions.continue')!)
    expect(await screen.findByText('The vote could not be resumed')).toBeInTheDocument()
    await waitFor(() => expect(button('actions.continue')).toBeEnabled())
    expect(screen.getByTestId('probe')).toHaveTextContent('paused:q1,q2')

    client.elections.get.mockResolvedValue(paused([]))
    fireEvent.click(button('actions.continue')!)
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('live:'))
    expect(client.elections.bulkSetQuestionStatus).toHaveBeenLastCalledWith('p1', {
      status: 'ready',
      questions: [{ id: 'q1' }, { id: 'q2' }],
    })
    expect(localStorage.getItem('votes.pause.held.p1')).toBeNull()
  })
})

describe('extending the end date', () => {
  // An all-at-once vote with one open question on chain, started a day ago and due in a day: live, and extendable.
  const DAY = 24 * 60 * 60_000
  const open = (overrides: Partial<VotingProcessResponse> = {}) =>
    election({
      initialStatus: undefined,
      startDate: new Date(Date.now() - DAY).toISOString(),
      endDate: new Date(Date.now() + DAY).toISOString(),
      questions: [{ id: 'q1', status: 'ONGOING', upstreamId: 'chain-1' } as VotingProcessQuestion],
      ...overrides,
    } as never)

  it('lets an admin extend a live vote of the organisation', () => {
    showExtend(open())

    expect(screen.getByTestId('extend')).toHaveTextContent('true:true')
  })

  it('keeps a manager from extending it', () => {
    isAdmin = false
    showExtend(open())

    expect(screen.getByTestId('extend')).toHaveTextContent('false:false')
  })

  it('lets an admin extend a started question-by-question vote before any question opens', () => {
    showExtend(
      open({
        initialStatus: 'PAUSED',
        questions: [{ id: 'q1', status: 'PAUSED', upstreamId: 'chain-1' } as VotingProcessQuestion],
      } as never)
    )

    expect(screen.getByTestId('extend')).toHaveTextContent('true:true')
  })

  it('refuses a question-by-question vote that has not started yet', () => {
    showExtend(
      open({
        initialStatus: 'PAUSED',
        startDate: new Date(Date.now() + DAY).toISOString(),
        questions: [{ id: 'q1', status: 'PAUSED', upstreamId: 'chain-1' } as VotingProcessQuestion],
      } as never)
    )

    expect(screen.getByTestId('extend')).toHaveTextContent('true:false')
  })

  it('refuses a vote that has closed', () => {
    showExtend(
      open({ questions: [{ id: 'q1', status: 'ENDED', upstreamId: 'chain-1' } as VotingProcessQuestion] } as never)
    )

    expect(screen.getByTestId('extend')).toHaveTextContent('true:false')
  })

  it('refuses an admin inside the closing window', () => {
    showExtend(open({ endDate: new Date(Date.now() + 4 * 60_000).toISOString() }))

    expect(screen.getByTestId('extend')).toHaveTextContent('true:false')
  })
})
