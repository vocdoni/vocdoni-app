import userEvent from '@testing-library/user-event'
import { EditIcon } from '~theme/icons'
import { quantity } from '~utils/numbers'
import { createTestMemoryRouter, render, screen, TestRouterProvider, waitFor } from '~src/test-utils'
import { createRef } from 'react'
import {
  FacetAction,
  FacetCreate,
  FacetEditBox,
  FacetEditRow,
  FacetHint,
  FacetItem,
  FacetRail,
  FacetSection,
} from './FacetList'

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

  it('submits a typed name on Enter and clears the field once it is created', async () => {
    const onCreate = vi.fn().mockResolvedValue(true)
    render(<FacetCreate label='New label name' placeholder='New label' submitLabel='Create' onCreate={onCreate} />)

    const input = screen.getByRole('textbox', { name: 'New label name' })
    await userEvent.type(input, 'Urgent{Enter}')

    expect(onCreate).toHaveBeenCalledTimes(1)
    expect(onCreate).toHaveBeenCalledWith('Urgent')
    await waitFor(() => expect(input).toHaveValue(''))
  })

  it('shows what the validator refuses and creates nothing', async () => {
    const onCreate = vi.fn()
    const validate = (name: string) => (name ? undefined : 'The label needs a name.')
    render(
      <FacetCreate
        label='New label name'
        placeholder='New label'
        submitLabel='Create'
        validate={validate}
        onCreate={onCreate}
      />
    )

    await userEvent.click(screen.getByRole('button', { name: 'Create' }))

    expect(await screen.findByText('The label needs a name.')).toBeInTheDocument()
    expect(onCreate).not.toHaveBeenCalled()
  })

  it('moves focus back to the name field once the item is created', async () => {
    const user = userEvent.setup()
    const onCreate = vi.fn().mockResolvedValue(true)
    render(<FacetCreate label='New label name' placeholder='New label' submitLabel='Create' onCreate={onCreate} />)

    const input = screen.getByRole('textbox', { name: 'New label name' })
    await user.type(input, 'Urgent')
    await user.click(screen.getByRole('button', { name: 'Create' }))

    await waitFor(() => expect(input).toHaveValue(''))
    expect(input).toHaveFocus()
  })

  it('ignores a second Enter while the first create is still in flight', async () => {
    let finishCreate: (created: boolean) => void = () => {}
    const onCreate = vi.fn(() => new Promise<boolean>((resolve) => (finishCreate = resolve)))
    render(<FacetCreate label='New label name' placeholder='New label' submitLabel='Create' onCreate={onCreate} />)

    const input = screen.getByRole('textbox', { name: 'New label name' })
    await userEvent.type(input, 'Urgent{Enter}{Enter}')

    expect(onCreate).toHaveBeenCalledTimes(1)
    finishCreate(true)
    await waitFor(() => expect(input).toHaveValue(''))
  })

  it('keeps the typed name when the create is refused', async () => {
    const onCreate = vi.fn().mockResolvedValue(false)
    render(<FacetCreate label='New label name' placeholder='New label' submitLabel='Create' onCreate={onCreate} />)

    const input = screen.getByRole('textbox', { name: 'New label name' })
    await userEvent.type(input, 'Urgent{Enter}')

    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1))
    expect(input).toHaveValue('Urgent')
  })

  it('calls the action by its text and hands its button to the ref', async () => {
    const onClick = vi.fn()
    const ref = createRef<HTMLButtonElement>()
    render(
      <FacetAction ref={ref} onClick={onClick}>
        Edit labels
      </FacetAction>
    )

    await userEvent.click(screen.getByRole('button', { name: 'Edit labels' }))
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(ref.current).toBe(screen.getByRole('button', { name: 'Edit labels' }))
  })

  it('renders the boxed edit form around its children', () => {
    render(
      <FacetEditBox>
        <input aria-label='Name' />
      </FacetEditBox>
    )

    expect(screen.getByRole('textbox', { name: 'Name' })).toBeInTheDocument()
  })

  it('marks the icon and the count of a row with a warning tone, and not its label', () => {
    render(<FacetItem label='To review' count={8} selected={false} icon={EditIcon} tone='warning' onSelect={vi.fn()} />)

    const row = screen.getByRole('button', { name: /^To review/ })
    expect(screen.getByText(quantity(8))).toHaveAttribute('data-tone', 'warning')
    expect(row.querySelector('svg')?.parentElement).toHaveAttribute('data-tone', 'warning')
    expect(screen.getByText('To review')).not.toHaveAttribute('data-tone')
  })
})
