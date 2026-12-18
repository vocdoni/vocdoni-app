import userEvent from '@testing-library/user-event'
import { render, screen } from '~src/test-utils'
import { CensusVotesPopover } from './CensusVotesPopover'

const votes = vi.hoisted(() => ({ value: { rows: [], complete: false } as unknown }))

vi.mock('~queries/votes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~queries/votes')>()),
  useCensusVotes: () => votes.value,
}))

const row = (id: string, title: string, state: string) => ({
  process: { id, title, published: true, questions: [] },
  state,
})

describe('CensusVotesPopover', () => {
  beforeEach(() => {
    votes.value = { rows: [], complete: false }
  })

  it('shows nothing while the votes are not read in full', () => {
    votes.value = { rows: [row('a', 'Assemblea', 'live')], complete: false }
    render(<CensusVotesPopover groupId='g1' />)

    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('shows nothing for a census no vote uses', () => {
    votes.value = { rows: [], complete: true }
    render(<CensusVotesPopover groupId='g1' />)

    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('names an untitled draft the way the votes list does', async () => {
    const user = userEvent.setup()
    votes.value = { rows: [row('d1', '', 'draft')], complete: true }
    render(<CensusVotesPopover groupId='g1' />)

    await user.click(screen.getByRole('button', { name: 'Used in 1 vote' }))

    expect(await screen.findByText('Not defined yet')).toBeInTheDocument()
  })

  it('counts the votes and lists each one with its state', async () => {
    const user = userEvent.setup()
    votes.value = { rows: [row('a', 'Assemblea', 'live'), row('b', 'Junta', 'draft')], complete: true }
    render(<CensusVotesPopover groupId='g1' />)

    await user.click(screen.getByRole('button', { name: 'Used in 2 votes' }))

    expect(await screen.findByRole('dialog', { name: 'Votes with this census' })).toBeInTheDocument()
    expect(screen.getByText('Assemblea')).toBeInTheDocument()
    expect(screen.getByText('Live')).toBeInTheDocument()
    expect(screen.getByText('Junta')).toBeInTheDocument()
    expect(screen.getByText('Draft')).toBeInTheDocument()
    expect(
      screen.getByText(
        'Votes follow this census: adding or removing members also changes the votes that have not ended.'
      )
    ).toBeInTheDocument()
  })
})
