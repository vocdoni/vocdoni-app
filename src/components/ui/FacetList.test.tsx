import userEvent from '@testing-library/user-event'
import { EditIcon } from '~theme/icons'
import { quantity } from '~utils/numbers'
import { createTestMemoryRouter, render, screen, TestRouterProvider } from '~src/test-utils'
import { FacetEditBox, FacetEditRow, FacetHint, FacetItem, FacetRail, FacetSection } from './FacetList'

describe('FacetList', () => {
  it('names the rail as a complementary region and titles its sections', () => {
    render(
      <FacetRail aria-label='Filters'>
        <FacetSection title='Lists'>
          <FacetHint>Pick one</FacetHint>
        </FacetSection>
      </FacetRail>
    )

    expect(screen.getByRole('complementary', { name: 'Filters' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Lists' })).toBeInTheDocument()
    expect(screen.getByText('Pick one')).toBeInTheDocument()
  })

  it('shows a single row as pressed when it is the one chosen', async () => {
    const onSelect = vi.fn()
    const { rerender } = render(<FacetItem label='All' count={1234} selected={false} onSelect={onSelect} />)

    const row = screen.getByRole('button', { name: /^All/ })
    expect(row).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText(quantity(1234))).toBeInTheDocument()

    await userEvent.click(row)
    expect(onSelect).toHaveBeenCalledTimes(1)

    rerender(<FacetItem label='All' count={1234} selected onSelect={onSelect} />)
    expect(screen.getByRole('button', { name: /^All/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('renders a single row with a path as a link, marked as the page when chosen', async () => {
    const onSelect = vi.fn()
    const renderRow = (selected: boolean) => {
      const router = createTestMemoryRouter(
        [
          {
            path: '*',
            element: <FacetItem label='Board' selected={selected} to='/members?census=c1' onSelect={onSelect} />,
          },
        ],
        { initialEntries: ['/'] }
      )
      return render(<TestRouterProvider router={router} />)
    }
    const { unmount } = renderRow(false)

    const link = screen.getByRole('link', { name: 'Board' })
    expect(link).toHaveAttribute('href', '/members?census=c1')
    expect(link).not.toHaveAttribute('aria-current')
    expect(link).not.toHaveAttribute('aria-pressed')

    await userEvent.click(link)
    expect(onSelect).toHaveBeenCalledTimes(1)
    unmount()

    renderRow(true)
    expect(screen.getByRole('link', { name: 'Board' })).toHaveAttribute('aria-current', 'page')
  })

  it('shows a multiple row as a checked checkbox', () => {
    render(<FacetItem label='Ana' mode='multiple' selected onSelect={vi.fn()} />)

    const row = screen.getByRole('checkbox', { name: 'Ana' })
    expect(row).toHaveAttribute('aria-checked', 'true')
    expect(row).not.toHaveAttribute('aria-pressed')
  })

  it('calls each action of an edit row by its name', async () => {
    const onRename = vi.fn()
    const onDelete = vi.fn()
    render(
      <FacetEditRow
        label='Spring'
        actions={[
          { label: 'Rename "Spring"', icon: EditIcon, onClick: onRename },
          { label: 'Delete "Spring"', icon: EditIcon, onClick: onDelete },
        ]}
      />
    )

    expect(screen.getByText('Spring')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Rename "Spring"' }))
    expect(onRename).toHaveBeenCalledTimes(1)
    expect(onDelete).not.toHaveBeenCalled()
  })

  it('renders the boxed edit form around its children', () => {
    render(
      <FacetEditBox>
        <input aria-label='Name' />
      </FacetEditBox>
    )

    expect(screen.getByRole('textbox', { name: 'Name' })).toBeInTheDocument()
  })
})
