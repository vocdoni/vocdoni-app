import userEvent from '@testing-library/user-event'
import { render, screen, waitFor } from '~src/test-utils'
import { useIsMobile } from '~components/ui/useIsMobile'
import { ResponsiveMenu } from './ResponsiveMenu'

vi.mock('~components/ui/useIsMobile', () => ({ useIsMobile: vi.fn() }))

const items = (onEdit = vi.fn(), onDelete = vi.fn()) => [
  { value: 'delete', label: 'Delete', onSelect: onDelete, danger: true },
  { value: 'edit', label: 'Edit', onSelect: onEdit },
  { value: 'docs', label: 'Docs', href: 'https://example.com/docs' },
]

describe('ResponsiveMenu', () => {
  describe('from md', () => {
    beforeEach(() => vi.mocked(useIsMobile).mockReturnValue(false))

    it('opens a dropdown from a trigger named by the label', async () => {
      render(<ResponsiveMenu label='Vote actions' items={items()} />)
      const trigger = screen.getByRole('button', { name: 'Vote actions' })
      expect(trigger).toHaveAttribute('aria-haspopup', 'menu')

      await userEvent.click(trigger)
      expect(await screen.findByRole('menuitem', { name: 'Edit' })).toBeInTheDocument()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('calls onOpen once per opening, from the keyboard as well', async () => {
      const onOpen = vi.fn()
      render(<ResponsiveMenu label='Vote actions' items={items()} onOpen={onOpen} />)
      screen.getByRole('button', { name: 'Vote actions' }).focus()
      await userEvent.keyboard('{Enter}')
      await screen.findByRole('menuitem', { name: 'Edit' })
      expect(onOpen).toHaveBeenCalledTimes(1)

      await userEvent.keyboard('{Escape}')
      await waitFor(() => expect(screen.queryByRole('menuitem', { name: 'Edit' })).not.toBeInTheDocument())
      expect(onOpen).toHaveBeenCalledTimes(1)
    })

    it('puts destructive items last and marks them', async () => {
      render(<ResponsiveMenu label='Vote actions' items={items()} />)
      await userEvent.click(screen.getByRole('button', { name: 'Vote actions' }))

      const names = (await screen.findAllByRole('menuitem')).map((item) => item.textContent)
      expect(names).toEqual(['Edit', 'Docs', 'Delete'])
      expect(screen.getByRole('menuitem', { name: 'Delete' })).toHaveAttribute('data-danger', 'true')
      expect(screen.getByRole('menuitem', { name: 'Edit' })).not.toHaveAttribute('data-danger')
    })

    it('fires onSelect', async () => {
      const onEdit = vi.fn()
      render(<ResponsiveMenu label='Vote actions' items={items(onEdit)} />)
      await userEvent.click(screen.getByRole('button', { name: 'Vote actions' }))
      await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }))

      await waitFor(() => expect(onEdit).toHaveBeenCalledTimes(1))
    })

    it('renders an item with href as a link', async () => {
      render(<ResponsiveMenu label='Vote actions' items={items()} />)
      await userEvent.click(screen.getByRole('button', { name: 'Vote actions' }))

      expect(await screen.findByRole('menuitem', { name: 'Docs' })).toHaveAttribute('href', 'https://example.com/docs')
    })

    it('rules off the destructive items, and only when other items come before them', async () => {
      const { unmount } = render(<ResponsiveMenu label='Vote actions' items={items()} />)
      await userEvent.click(screen.getByRole('button', { name: 'Vote actions' }))
      await screen.findByRole('menuitem', { name: 'Delete' })

      const separator = document.querySelector('[data-scope="menu"][data-part="separator"]')
      expect(separator).not.toBeNull()
      expect(
        separator!.compareDocumentPosition(screen.getByRole('menuitem', { name: 'Delete' })) &
          Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy()
      unmount()

      render(<ResponsiveMenu label='Only danger' items={[{ value: 'delete', label: 'Delete', danger: true }]} />)
      await userEvent.click(screen.getByRole('button', { name: 'Only danger' }))
      await screen.findByRole('menuitem', { name: 'Delete' })
      expect(document.querySelector('[data-scope="menu"][data-part="separator"]')).toBeNull()
    })

    it('shows an item description under its label, and finds an item by its test id', async () => {
      render(
        <ResponsiveMenu
          label='Vote actions'
          items={[{ value: 'csv', label: 'Import a file', description: 'From a spreadsheet', testId: 'import-csv' }]}
        />
      )
      await userEvent.click(screen.getByRole('button', { name: 'Vote actions' }))

      const item = await screen.findByRole('menuitem', { name: /Import a file/ })
      expect(item).toHaveTextContent('From a spreadsheet')
      expect(item).toHaveAttribute('data-described')
      expect(screen.getByTestId('import-csv')).toBe(item)
    })

    it('uses a given trigger', () => {
      render(<ResponsiveMenu label='Vote actions' trigger={<button>Open</button>} items={items()} />)

      expect(screen.getByRole('button', { name: 'Open' })).toBeInTheDocument()
    })
  })

  describe('below md', () => {
    beforeEach(() => vi.mocked(useIsMobile).mockReturnValue(true))

    it('opens a bottom sheet named by the label, with a Cancel button', async () => {
      render(<ResponsiveMenu label='Vote actions' items={items()} />)
      const trigger = screen.getByRole('button', { name: 'Vote actions' })
      expect(trigger).toHaveAttribute('aria-haspopup', 'dialog')

      await userEvent.click(trigger)
      expect(await screen.findByRole('dialog', { name: 'Vote actions' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
      expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    })

    it('calls onOpen when the sheet opens', async () => {
      const onOpen = vi.fn()
      render(<ResponsiveMenu label='Vote actions' items={items()} onOpen={onOpen} />)
      await userEvent.click(screen.getByRole('button', { name: 'Vote actions' }))

      expect(onOpen).toHaveBeenCalledTimes(1)
    })

    it('titles the sheet with what it acts on', async () => {
      render(<ResponsiveMenu label='Vote actions' title='Annual budget' items={items()} />)
      await userEvent.click(screen.getByRole('button', { name: 'Vote actions' }))

      expect(await screen.findByRole('dialog', { name: 'Annual budget' })).toBeInTheDocument()
    })

    it('opens an external item in a new tab and never follows a disabled one', async () => {
      render(
        <ResponsiveMenu
          label='Vote actions'
          items={[
            { value: 'explorer', label: 'Explorer', href: 'https://explorer.example/p', external: true },
            { value: 'pdf', label: 'Report', href: 'https://example.com/report.pdf', disabled: true },
          ]}
        />
      )
      await userEvent.click(screen.getByRole('button', { name: 'Vote actions' }))
      await screen.findByRole('dialog')

      const explorer = screen.getByRole('link', { name: 'Explorer' })
      expect(explorer).toHaveAttribute('target', '_blank')
      expect(explorer).toHaveAttribute('rel', 'noopener noreferrer')
      expect(screen.queryByRole('link', { name: 'Report' })).toBeNull()
      expect(screen.getByRole('button', { name: 'Report' })).toBeDisabled()
    })

    it('lists destructive items last and marks them', async () => {
      render(<ResponsiveMenu label='Vote actions' items={items()} />)
      await userEvent.click(screen.getByRole('button', { name: 'Vote actions' }))
      await screen.findByRole('dialog')

      const rows = ['Edit', 'Docs', 'Delete'].map((name) => screen.getByText(name))
      expect(rows[0].compareDocumentPosition(rows[2]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(screen.getByRole('button', { name: 'Delete' })).toHaveAttribute('data-danger', 'true')
      expect(screen.getByRole('link', { name: 'Docs' })).toHaveAttribute('href', 'https://example.com/docs')
    })

    it('fires onSelect and closes the sheet', async () => {
      const onEdit = vi.fn()
      render(<ResponsiveMenu label='Vote actions' items={items(onEdit)} />)
      await userEvent.click(screen.getByRole('button', { name: 'Vote actions' }))
      await userEvent.click(await screen.findByRole('button', { name: 'Edit' }))

      await waitFor(() => expect(onEdit).toHaveBeenCalledTimes(1))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('runs onSelect only once the sheet has closed', async () => {
      // Recorded, not asserted: onExitComplete runs the handler while the closed content is still mounted.
      const dialogStates: string[] = []
      const onEdit = vi.fn(() =>
        dialogStates.push(screen.queryByRole('dialog')?.getAttribute('data-state') ?? 'closed')
      )
      render(<ResponsiveMenu label='Vote actions' items={items(onEdit)} />)
      await userEvent.click(screen.getByRole('button', { name: 'Vote actions' }))
      await userEvent.click(await screen.findByRole('button', { name: 'Edit' }))

      await waitFor(() => expect(onEdit).toHaveBeenCalledTimes(1))
      expect(dialogStates).toEqual(['closed'])
    })

    it('shows an item description under its label, and finds an item by its test id', async () => {
      render(
        <ResponsiveMenu
          label='Vote actions'
          items={[{ value: 'csv', label: 'Import a file', description: 'From a spreadsheet', testId: 'import-csv' }]}
        />
      )
      await userEvent.click(screen.getByRole('button', { name: 'Vote actions' }))
      await screen.findByRole('dialog')

      const row = screen.getByTestId('import-csv')
      expect(row).toHaveTextContent('From a spreadsheet')
      expect(screen.getByRole('button', { name: /Import a file/ })).toBe(row)
    })

    it('closes from the Cancel button without selecting', async () => {
      const onEdit = vi.fn()
      render(<ResponsiveMenu label='Vote actions' items={items(onEdit)} />)
      await userEvent.click(screen.getByRole('button', { name: 'Vote actions' }))
      await userEvent.click(await screen.findByRole('button', { name: 'Cancel' }))

      expect(onEdit).not.toHaveBeenCalled()
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    })
  })
})
