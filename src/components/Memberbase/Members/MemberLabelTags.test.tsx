import userEvent from '@testing-library/user-event'
import { render, screen } from '~src/test-utils'
import type { MemberLabel } from '~src/queries/labels'
import type { Member } from '~src/queries/members'
import { MemberLabelTags } from './MemberLabelTags'

const labelsState = vi.hoisted(() => ({ labels: [] as MemberLabel[] }))

vi.mock('~src/queries/labels', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/labels')>()
  return { ...actual, useLabels: () => ({ data: { labels: labelsState.labels, max: 10 } }) }
})

const label = (id: string, name: string, membersCount: number): MemberLabel => ({
  id,
  name,
  membersCount,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
})

const member = (labels: string[]) => ({ id: '1', name: 'Ada', labels }) as Member

describe('MemberLabelTags', () => {
  beforeEach(() => {
    labelsState.labels = [label('l1', 'Board', 1), label('l2', 'Volunteers', 5), label('l3', 'Treasury', 3)]
  })

  it('shows the rarest label and folds the rest into a focusable text that names them', () => {
    render(<MemberLabelTags member={member(['l2', 'l3', 'l1'])} />)

    expect(screen.getByText('Board')).toBeInTheDocument()
    expect(screen.queryByText('Treasury')).not.toBeInTheDocument()
    expect(screen.queryByText('Volunteers')).not.toBeInTheDocument()
    const more = screen.getByText('and 2 more').closest('[tabindex]')
    expect(more).toHaveAttribute('tabindex', '0')
    expect(more).toHaveTextContent('Also Treasury, Volunteers')
  })

  it('shows both labels in full, without a "more" text, when a member has two', () => {
    render(<MemberLabelTags member={member(['l2', 'l1'])} />)

    expect(screen.getByText('Board')).toBeInTheDocument()
    expect(screen.getByText('Volunteers')).toBeInTheDocument()
    expect(screen.queryByText(/more/)).not.toBeInTheDocument()
  })

  it('keeps the tooltip naming the hidden labels out of session replays', async () => {
    const user = userEvent.setup()
    render(<MemberLabelTags member={member(['l2', 'l3', 'l1'])} />)

    await user.hover(screen.getByText('and 2 more'))

    expect(await screen.findByRole('tooltip')).toHaveClass('ph-no-capture')
    expect(screen.getByRole('tooltip')).toHaveTextContent('Treasury, Volunteers')
  })
})
