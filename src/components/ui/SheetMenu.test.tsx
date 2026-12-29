import userEvent from '@testing-library/user-event'
import { type ReactElement, useState } from 'react'
import { useNavigate } from 'react-router'
import { useIsDesktop, useIsMobile } from '~components/ui/useIsMobile'
import { act, render as renderPlain, screen, TestMemoryRouter, waitFor } from '~src/test-utils'
import { SheetMenu, useSheetMenuLayer } from './SheetMenu'

vi.mock('~components/ui/useIsMobile', () => ({ useIsMobile: vi.fn(), useIsDesktop: vi.fn(() => false) }))

type ExampleProps = {
  onAccount?: () => void
  onPick?: (value: string) => void
}

const Layer = () => <span>{useSheetMenuLayer()}</span>

const Example = ({ onAccount, onPick = vi.fn() }: ExampleProps) => {
  const [view, setView] = useState<'root' | 'languages'>('root')

  return (
    <SheetMenu.Root
      label='Account'
      trigger={<button>Open account</button>}
      view={view}
      viewFocus={view === 'root' ? 'language' : undefined}
      onBack={view === 'languages' ? () => setView('root') : undefined}
    >
      {view === 'root' ? (
        <>
          <SheetMenu.Head title='Marta Soler' description='marta@example.test' />
          <SheetMenu.Group>
            <SheetMenu.Item value='account' onSelect={onAccount}>
              My account
            </SheetMenu.Item>
            <SheetMenu.Item
              value='language'
              closeOnSelect={false}
              onSelect={() => setView('languages')}
              trailing='Català'
            >
              Language
            </SheetMenu.Item>
          </SheetMenu.Group>
          <SheetMenu.Separator />
          <SheetMenu.Slot>
            <Layer />
          </SheetMenu.Slot>
          <SheetMenu.Close />
        </>
      ) : (
        <>
          <SheetMenu.Item value='back' closeOnSelect={false} onSelect={() => setView('root')}>
            Back
          </SheetMenu.Item>
          <SheetMenu.RadioGroup
            value='ca'
            closeOnSelect={false}
            aria-label='Language'
            onValueChange={(value) => {
              onPick(value)
              setView('root')
            }}
          >
            <SheetMenu.RadioItem value='ca'>Català</SheetMenu.RadioItem>
            <SheetMenu.RadioItem value='en'>English</SheetMenu.RadioItem>
          </SheetMenu.RadioGroup>
        </>
      )}
    </SheetMenu.Root>
  )
}

// It closes when the page changes, so it needs a router
const render = (ui: ReactElement) => renderPlain(ui, { wrapper: TestMemoryRouter })

const trigger = () => screen.getByRole('button', { name: 'Open account' })

describe('SheetMenu', () => {
  describe('crossing lg, where the frame swaps its triggers', () => {
    it.each([
      ['a dropdown turned from a tablet to a desktop', false, false, 'menu'],
      ['a dropdown narrowed from a desktop', false, true, 'menu'],
      ['a sheet widened past lg', true, false, 'dialog'],
    ])('closes %s', async (_, isMobile, wasDesktop, role) => {
      vi.mocked(useIsMobile).mockReturnValue(isMobile)
      vi.mocked(useIsDesktop).mockReturnValue(wasDesktop)
      const onOpenChange = vi.fn()
      const menu = () => (
        <SheetMenu.Root label='Account' trigger={<button>Open account</button>} onOpenChange={onOpenChange}>
          <SheetMenu.Item value='account'>My account</SheetMenu.Item>
        </SheetMenu.Root>
      )
      const { rerender } = render(menu())
      await userEvent.click(trigger())
      await screen.findByRole(role)

      vi.mocked(useIsDesktop).mockReturnValue(!wasDesktop)
      rerender(menu())

      await waitFor(() => expect(screen.queryByRole(role)).not.toBeInTheDocument())
      expect(onOpenChange).toHaveBeenLastCalledWith(false)
    })
  })

  it.each([
    ['a dropdown', false, 'menu'],
    ['a sheet', true, 'dialog'],
  ])('closes %s when the page changes under it', async (_, isMobile, role) => {
    vi.mocked(useIsMobile).mockReturnValue(isMobile)
    let navigate!: ReturnType<typeof useNavigate>
    const GrabNavigate = () => {
      navigate = useNavigate()
      return null
    }
    render(
      <>
        <GrabNavigate />
        <Example />
      </>
    )
    await userEvent.click(trigger())
    await screen.findByRole(role)

    await act(async () => navigate('/elsewhere'))

    await waitFor(() => expect(screen.queryByRole(role)).not.toBeInTheDocument())
  })

  it.each([
    ['a dropdown', false, 'menuitemradio'],
    ['a sheet', true, 'radio'],
  ])('tells %s when the current choice is chosen again', async (_, isMobile, role) => {
    vi.mocked(useIsMobile).mockReturnValue(isMobile)
    const onValueChange = vi.fn()
    const onReselect = vi.fn()
    render(
      <SheetMenu.Root label='Account' trigger={<button>Open account</button>}>
        <SheetMenu.RadioGroup value='ca' closeOnSelect={false} onValueChange={onValueChange} onReselect={onReselect}>
          <SheetMenu.RadioItem value='ca'>Català</SheetMenu.RadioItem>
        </SheetMenu.RadioGroup>
      </SheetMenu.Root>
    )
    await userEvent.click(trigger())

    await userEvent.click(await screen.findByRole(role, { name: 'Català' }))

    expect(onReselect).toHaveBeenCalledTimes(1)
    expect(onValueChange).not.toHaveBeenCalled()
  })

  describe('from md', () => {
    beforeEach(() => vi.mocked(useIsMobile).mockReturnValue(false))

    const open = async () => {
      trigger().focus()
      await userEvent.keyboard('{Enter}')
      return screen.findByRole('menu', { name: 'Account' })
    }

    it('is a menu named by its label, with no closing button', async () => {
      render(<Example />)
      expect(trigger()).toHaveAttribute('aria-haspopup', 'menu')

      await open()

      expect(screen.getByRole('menuitem', { name: 'My account' })).toBeInTheDocument()
      expect(screen.getByRole('menuitem', { name: /Language/ })).toHaveTextContent('Català')
      expect(screen.getByText('marta@example.test')).toBeInTheDocument()
      expect(screen.getByText('menu')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('runs an action after it has closed and given focus back', async () => {
      const seen: unknown[] = []
      const onAccount = vi.fn(() =>
        seen.push(document.activeElement, screen.queryByRole('menu')?.getAttribute('data-state') ?? 'closed')
      )
      render(<Example onAccount={onAccount} />)
      const menu = await open()
      await waitFor(() => expect(menu).toHaveFocus())

      // A frame between moving and clicking: see the same case in OrganizationSwitcher.test
      const account = screen.getByRole('menuitem', { name: 'My account' })
      await userEvent.hover(account)
      await new Promise((resolve) => requestAnimationFrame(resolve))
      await userEvent.click(account)

      await waitFor(() => expect(onAccount).toHaveBeenCalledTimes(1))
      expect(seen).toEqual([trigger(), 'closed'])
    })

    it('closes on Escape and returns focus to the trigger', async () => {
      render(<Example />)
      const menu = await open()
      await waitFor(() => expect(menu).toHaveFocus())

      await userEvent.keyboard('{Escape}')

      await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
      await waitFor(() => expect(trigger()).toHaveFocus())
    })

    // Enter acts on the highlighted item, so focus must not walk the links apart from it
    it('keeps its links out of the tab order, and closes on Tab', async () => {
      render(
        <SheetMenu.Root label='Account' trigger={<button>Open account</button>}>
          <SheetMenu.Item value='profile' asChild>
            <a href='/profile'>Profile</a>
          </SheetMenu.Item>
          <SheetMenu.Links links={[{ value: 'terms', label: 'Terms', href: '/terms' }]} />
        </SheetMenu.Root>
      )
      const menu = await open()
      await waitFor(() => expect(menu).toHaveFocus())
      for (const name of ['Profile', 'Terms'])
        expect(screen.getByRole('menuitem', { name })).toHaveAttribute('tabindex', '-1')

      await userEvent.tab()

      await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
      // A browser goes on to the next control of the page; user-event stops on the trigger
      expect(trigger()).toHaveFocus()
    })

    it('starts on the asked item when a key opens it, and on none for a pointer', async () => {
      render(
        <SheetMenu.Root label='Account' trigger={<button>Open account</button>} initialFocus='second'>
          <SheetMenu.Item value='first'>First</SheetMenu.Item>
          <SheetMenu.Item value='second'>Second</SheetMenu.Item>
        </SheetMenu.Root>
      )
      const menu = await open()
      await waitFor(() => expect(screen.getByRole('menuitem', { name: 'Second' })).toHaveAttribute('data-highlighted'))
      await waitFor(() => expect(menu).toHaveFocus())
      await userEvent.keyboard('{Escape}')
      await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())

      await userEvent.click(trigger())
      const reopened = await screen.findByRole('menu')
      await waitFor(() => expect(reopened).toHaveFocus())
      await new Promise((resolve) => requestAnimationFrame(resolve))
      expect(reopened.querySelector('[data-highlighted]')).toBeNull()
    })

    it('tells the trigger when focus comes back from a pointer, until it is left', async () => {
      render(<Example />)
      await userEvent.click(trigger())
      await waitFor(() => expect(screen.getByRole('menu')).toHaveFocus())
      expect(trigger()).toHaveAttribute('aria-expanded', 'true')
      const account = screen.getByRole('menuitem', { name: 'My account' })
      await userEvent.hover(account)
      await new Promise((resolve) => requestAnimationFrame(resolve))
      await userEvent.click(account)

      await waitFor(() => expect(trigger()).toHaveFocus())
      expect(trigger()).toHaveAttribute('data-pointer')
      expect(trigger()).toHaveAttribute('aria-expanded', 'false')

      await userEvent.tab()
      expect(trigger()).not.toHaveAttribute('data-pointer')
    })

    it('swaps views in place, moves the highlight into each, and goes back on Escape', async () => {
      const onPick = vi.fn()
      render(<Example onPick={onPick} />)
      const menu = await open()

      await userEvent.click(screen.getByRole('menuitem', { name: /Language/ }))

      const back = screen.getByRole('menuitem', { name: 'Back' })
      await waitFor(() => expect(back).toHaveAttribute('data-highlighted'))
      expect(menu).toHaveFocus()

      await userEvent.keyboard('{Escape}')
      const language = screen.getByRole('menuitem', { name: /Language/ })
      await waitFor(() => expect(language).toHaveAttribute('data-highlighted'))

      await userEvent.click(language)
      expect(screen.getByRole('menuitemradio', { name: 'Català' })).toHaveAttribute('aria-checked', 'true')
      await userEvent.click(screen.getByRole('menuitemradio', { name: 'English' }))
      expect(onPick).toHaveBeenCalledWith('en')
      expect(screen.getByRole('menu', { name: 'Account' })).toBeInTheDocument()
    })
  })

  describe('below md', () => {
    beforeEach(() => vi.mocked(useIsMobile).mockReturnValue(true))

    const open = async () => {
      await userEvent.click(trigger())
      const sheet = await screen.findByRole('dialog', { name: 'Account' })
      // The trap takes focus a moment after opening: a click before that would leave focus behind on close
      await waitFor(() => expect(sheet).toContainElement(document.activeElement as HTMLElement))
      return sheet
    }

    it('is a sheet named by its label, with a closing button', async () => {
      render(<Example />)
      expect(trigger()).toHaveAttribute('aria-haspopup', 'dialog')

      await open()

      expect(screen.getByRole('button', { name: 'My account' })).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'Marta Soler' })).toBeInTheDocument()
      expect(screen.getByText('sheet')).toBeInTheDocument()
      expect(screen.queryByRole('menu')).not.toBeInTheDocument()

      await userEvent.click(screen.getByRole('button', { name: 'Close' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      await waitFor(() => expect(trigger()).toHaveFocus())
    })

    it('runs an action after it has closed and given focus back', async () => {
      const seen: unknown[] = []
      const onAccount = vi.fn(() => seen.push(document.activeElement))
      render(<Example onAccount={onAccount} />)
      await open()

      await userEvent.click(screen.getByRole('button', { name: 'My account' }))

      await waitFor(() => expect(onAccount).toHaveBeenCalledTimes(1))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(seen).toEqual([trigger()])
    })

    it('swaps views in place, focuses into each, and goes back on Escape', async () => {
      const onPick = vi.fn()
      render(<Example onPick={onPick} />)
      await open()

      await userEvent.click(screen.getByRole('button', { name: /Language/ }))
      await waitFor(() => expect(screen.getByRole('button', { name: 'Back' })).toHaveFocus())
      expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument()

      await userEvent.keyboard('{Escape}')
      await waitFor(() => expect(screen.getByRole('button', { name: /Language/ })).toHaveFocus())

      await userEvent.click(screen.getByRole('button', { name: /Language/ }))
      expect(screen.getByRole('radio', { name: 'Català' })).toHaveAttribute('aria-checked', 'true')
      await userEvent.click(screen.getByRole('radio', { name: 'English' }))
      expect(onPick).toHaveBeenCalledWith('en')
      expect(screen.getByRole('dialog', { name: 'Account' })).toBeInTheDocument()
    })
  })
})
