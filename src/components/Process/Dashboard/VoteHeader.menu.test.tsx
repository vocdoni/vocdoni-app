import userEvent from '@testing-library/user-event'
import type { VotingProcessResponse } from '@vocdoni/api-types'
import type { ReactNode } from 'react'
import { render, screen, TestMemoryRouter, waitFor } from '~src/test-utils'
import { setReactProvidersMock } from '~src/test-utils-react-providers-mock'
import type { EndDateFailure } from '~queries/process-end-date-change'
import { VoteHeader } from './VoteHeader'

// The "More" menu through the real ResponsiveMenu (desktop dropdown), so order, danger and links are the page's own.
let currentElection: VotingProcessResponse
let extendable = false
let lastFailure: EndDateFailure | undefined
let extendDialogOpen = false
let running = false

afterEach(() => {
  extendable = false
  running = false
  lastFailure = undefined
  extendDialogOpen = false
})

vi.mock('@vocdoni/react-components', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vocdoni/react-components')>()
  const { getReactProvidersMock } = await import('~src/test-utils-react-providers-mock')
  return { ...actual, ...getReactProvidersMock() }
})
vi.mock('~queries/process-end-date-change', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~queries/process-end-date-change')>()),
  useProcessEndDateChange: () => ({ lastFailure, pending: false, change: vi.fn(), retry: vi.fn(), reset: vi.fn() }),
}))
vi.mock('~components/Actions', () => {
  const ActionButton = ({ children }: { children: ReactNode }) => <button>{children}</button>
  return {
    ActionPause: ActionButton,
    ActionContinue: ActionButton,
    ActionEnd: ActionButton,
    CancelVoteDialog: () => null,
    EndVoteDialog: () => null,
    ExtendEndDateDialog: ({ open }: { open: boolean }) => {
      extendDialogOpen = open
      return null
    },
  }
})
vi.mock('~components/Actions/ActionsContext', async () => {
  const { deriveVoteState } = await import('~utils/vote-state')
  return {
    useActions: () => {
      const now = new Date()
      const state = deriveVoteState(currentElection, now)
      return {
        canManage: true,
        isAdmin: true,
        canExtend: extendable,
        disabled: running,
        now,
        state,
        votePause: { isHeld: false, heldQuestionIds: [] },
      }
    },
  }
})
// The dropdown, not the phone's sheet: the one width-dependent behaviour ResponsiveMenu has.
vi.mock('~components/ui/useIsMobile', () => ({ useIsMobile: () => false }))
vi.mock('./use-clone-as-draft', () => ({ useCloneAsDraft: () => ({ cloneAsDraft: vi.fn(), isCloning: false }) }))
vi.mock('~queries/process-end-date', () => ({ useProcessEarlyEndDate: () => ({ data: null }) }))

const live = {
  id: '0xabc',
  orgAddress: '0xorg',
  title: { default: 'Board election' },
  startDate: '2026-01-01T10:00:00Z',
  endDate: '2999-01-01T10:00:00Z',
  published: true,
  chainId: 'vocdoni/DEV/36',
  census: {},
  questions: [{ id: 'q1', title: { default: 'Q' }, choices: [], status: 'ONGOING', upstreamId: 'chain-1' }],
} as unknown as VotingProcessResponse

it('ends the vote menu with the destructive cancel and opens the outside pages in a new tab', async () => {
  currentElection = live
  setReactProvidersMock({ useElection: () => ({ election: live, status: 'ONGOING' }) })
  render(
    <TestMemoryRouter>
      <VoteHeader />
    </TestMemoryRouter>
  )

  // One name at every width: the word "More" shows from `lg`, the icon below it.
  await userEvent.click(screen.getByRole('button', { name: 'More actions' }))

  const items = await screen.findAllByRole('menuitem')
  expect(items.map((item) => item.textContent)).toEqual([
    'Show as voter',
    'Duplicate the vote',
    'View in explorer',
    'Cancel the vote',
  ])
  expect(items.at(-1)).toHaveAttribute('data-danger', 'true')
  for (const name of ['Show as voter', 'View in explorer']) {
    expect(screen.getByRole('menuitem', { name })).toHaveAttribute('target', '_blank')
  }
})

it('offers the end-date extension to an admin only while it can be extended, before cancelling', async () => {
  extendable = true
  currentElection = live
  setReactProvidersMock({ useElection: () => ({ election: live, status: 'ONGOING' }) })
  render(
    <TestMemoryRouter>
      <VoteHeader />
    </TestMemoryRouter>
  )

  await userEvent.click(screen.getByRole('button', { name: 'More actions' }))

  const items = await screen.findAllByRole('menuitem')
  expect(items.map((item) => item.textContent)).toEqual([
    'Show as voter',
    'Duplicate the vote',
    'View in explorer',
    'Extend the end date',
    'Cancel the vote',
  ])
})

it('disables the extension while a status change of the vote runs', async () => {
  extendable = true
  running = true
  currentElection = live
  setReactProvidersMock({ useElection: () => ({ election: live, status: 'ONGOING' }) })
  render(
    <TestMemoryRouter>
      <VoteHeader />
    </TestMemoryRouter>
  )

  await userEvent.click(screen.getByRole('button', { name: 'More actions' }))

  expect(await screen.findByRole('menuitem', { name: 'Extend the end date' })).toHaveAttribute('data-disabled')
})

it('keeps the extension in the menu after the window closed, while a retryable failure waits', async () => {
  lastFailure = { endDate: '2026-12-31T23:59:59Z', failedQuestionIds: ['q1'], kind: 'partial', retryable: true }
  currentElection = live
  setReactProvidersMock({ useElection: () => ({ election: live, status: 'ONGOING' }) })
  render(
    <TestMemoryRouter>
      <VoteHeader />
    </TestMemoryRouter>
  )

  await userEvent.click(screen.getByRole('button', { name: 'More actions' }))

  expect(await screen.findByRole('menuitem', { name: 'Extend the end date' })).toBeInTheDocument()
})

it('leaves the extension out after the window closed when the failure cannot be retried', async () => {
  lastFailure = { endDate: '2026-12-31T23:59:59Z', failedQuestionIds: [], kind: 'tooSoon', retryable: false }
  currentElection = live
  setReactProvidersMock({ useElection: () => ({ election: live, status: 'ONGOING' }) })
  render(
    <TestMemoryRouter>
      <VoteHeader />
    </TestMemoryRouter>
  )

  await userEvent.click(screen.getByRole('button', { name: 'More actions' }))

  await screen.findAllByRole('menuitem')
  expect(screen.queryByRole('menuitem', { name: 'Extend the end date' })).toBeNull()
})

it('leaves the extension out for a retryable failure when the vote has no extension window', async () => {
  lastFailure = { endDate: '2026-12-31T23:59:59Z', failedQuestionIds: ['q1'], kind: 'partial', retryable: true }
  const unpublished = { ...live, published: false } as unknown as VotingProcessResponse
  currentElection = unpublished
  setReactProvidersMock({ useElection: () => ({ election: unpublished, status: 'ONGOING' }) })
  render(
    <TestMemoryRouter>
      <VoteHeader />
    </TestMemoryRouter>
  )

  await userEvent.click(screen.getByRole('button', { name: 'More actions' }))

  await screen.findAllByRole('menuitem')
  expect(screen.queryByRole('menuitem', { name: 'Extend the end date' })).toBeNull()
})

it("links the explorer of the vote's own chain, and leaves the link out on an unknown chain", async () => {
  const open = async (election: VotingProcessResponse) => {
    currentElection = election
    setReactProvidersMock({ useElection: () => ({ election, status: 'ONGOING' }) })
    const view = render(
      <TestMemoryRouter>
        <VoteHeader />
      </TestMemoryRouter>
    )
    await userEvent.click(screen.getByRole('button', { name: 'More actions' }))
    await screen.findAllByRole('menuitem')
    return view
  }

  const { unmount } = await open(live)
  expect(screen.getByRole('menuitem', { name: 'View in explorer' })).toHaveAttribute(
    'href',
    'https://dev.explorer.vote/process/chain-1'
  )
  unmount()

  await open({ ...live, chainId: 'vocdoni/TEST/1' } as VotingProcessResponse)
  expect(screen.queryByRole('menuitem', { name: 'View in explorer' })).toBeNull()
})

it('closes the end-date dialog once the vote has no open question left to extend', async () => {
  extendable = true
  setReactProvidersMock({ useElection: () => ({ election: live, status: 'ONGOING' }) })
  const { rerender } = render(
    <TestMemoryRouter>
      <VoteHeader />
    </TestMemoryRouter>
  )
  await userEvent.click(screen.getByRole('button', { name: 'More actions' }))
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Extend the end date' }))
  await waitFor(() => expect(extendDialogOpen).toBe(true))

  // The vote ended while its dialog was open: the dialog cannot show, so the menu must not keep it marked open.
  const ended = { ...live, questions: [{ ...live.questions[0], status: 'ENDED' }] } as unknown as VotingProcessResponse
  setReactProvidersMock({ useElection: () => ({ election: ended, status: 'ENDED' }) })
  rerender(
    <TestMemoryRouter>
      <VoteHeader />
    </TestMemoryRouter>
  )

  await waitFor(() => expect(extendDialogOpen).toBe(false))
})
