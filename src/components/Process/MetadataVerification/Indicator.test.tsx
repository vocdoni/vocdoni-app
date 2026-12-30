import { fireEvent, render, screen, within } from '~src/test-utils'
import { MetadataVerificationContext, type MetadataVerificationContextValue } from './context'
import { MetadataVerificationIndicator } from './Indicator'
import type { ProcessVerification } from './verify'

const retry = vi.fn()

const verification = (over: Partial<ProcessVerification> = {}): ProcessVerification => ({
  status: 'verified',
  process: { electionId: 'p0', status: 'verified' },
  documents: [
    { electionId: 'e1', status: 'verified' },
    { electionId: 'e2', status: 'verified' },
  ],
  media: [],
  ...over,
})

const open = (over: Partial<MetadataVerificationContextValue>) => {
  const value: MetadataVerificationContextValue = {
    enabled: true,
    source: 'saas',
    pending: false,
    checking: false,
    failed: false,
    gate: 'allowed',
    retry,
    srcFor: (url) => url,
    ...over,
  }
  render(
    <MetadataVerificationContext.Provider value={value}>
      <MetadataVerificationIndicator />
    </MetadataVerificationContext.Provider>
  )
  fireEvent.click(screen.getByRole('button'))
  return screen.findByRole('dialog')
}

describe('MetadataVerificationIndicator', () => {
  beforeEach(() => retry.mockClear())

  it('says the vote is the published one, with no list of checks', async () => {
    const dialog = await open({ data: verification() })

    expect(dialog).toHaveTextContent('exactly the ones the organization published')
    expect(within(dialog).queryByRole('list')).not.toBeInTheDocument()
    expect(within(dialog).queryByRole('button')).not.toBeInTheDocument()
  })

  it('explains a check that could not run and offers to repeat it', async () => {
    const dialog = await open({ failed: true })

    expect(dialog).toHaveTextContent('We could not check')
    expect(within(dialog).queryByRole('list')).not.toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Try again' }))
    expect(retry).toHaveBeenCalledTimes(1)
  })

  it('names only the parts that do not match', async () => {
    const data = verification({
      status: 'mismatch',
      documents: [
        { electionId: 'e1', status: 'verified' },
        {
          electionId: 'e2',
          status: 'mismatch',
          fields: [
            { field: 'question-title', status: 'verified' },
            { field: 'choice-title', choice: 1, status: 'mismatch' },
          ],
        },
      ],
    })
    const dialog = await open({ data })

    expect(dialog).toHaveTextContent('Contact them before voting')
    const parts = within(dialog).getAllByRole('listitem')
    expect(parts.map((part) => part.textContent)).toEqual(['Question 2: Option 2 text'])
  })

  it('sends the organizer to support, not to themselves', async () => {
    const dialog = await open({ source: 'chain', data: verification({ status: 'mismatch' }) })

    expect(dialog).toHaveTextContent('Contact support')
  })
})
