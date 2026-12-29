import userEvent from '@testing-library/user-event'
import { useIsMobile } from '~components/ui/useIsMobile'
import { Routes } from '~routes'
import { render, screen, TestMemoryRouter, waitFor, within } from '~src/test-utils'
import { SidebarAccount } from './SidebarAccount'
import { TopBarAccount } from './TopBarAccount'

const state = vi.hoisted(() => ({ collapsed: false, language: 'ca', theme: 'system' }))
const logout = vi.hoisted(() => vi.fn())
const setTheme = vi.hoisted(() => vi.fn())
const navigateToLanguage = vi.hoisted(() => vi.fn())

vi.mock('~components/ui/useIsMobile', () => ({ useIsMobile: vi.fn(), useIsDesktop: () => true }))
vi.mock('./ShellProvider', () => ({ useShell: () => ({ collapsed: state.collapsed }) }))
vi.mock('~components/Auth/useAuth', () => ({ useAuth: () => ({ logout }) }))
vi.mock('next-themes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next-themes')>()),
  useTheme: () => ({ theme: state.theme, setTheme }),
}))
vi.mock('~i18n/usePublicLanguageRouting', () => ({
  usePublicLanguageRouting: () => ({ currentLanguage: state.language, navigateToLanguage }),
}))
vi.mock('~src/queries/account', () => ({
  useProfile: () => ({ data: { firstName: 'Marta', lastName: 'Soler', email: 'marta@example.test' } }),
}))

const appEnv = {
  LANGUAGES: { en: 'English', 'pt-br': 'Português (Brasil)', ca: 'Català' },
  TERMS_OF_SERVICE_URL: 'https://example.test/terms',
  PRIVACY_POLICY_URL: 'https://example.test/privacy',
}

const renderAccount = (Account = SidebarAccount, env: Record<string, unknown> = appEnv) =>
  render(
    <TestMemoryRouter>
      <Account />
    </TestMemoryRouter>,
    { appEnv: env }
  )

const trigger = () => screen.getByRole('button', { name: /^Account: profile, language, appearance and sign out\. / })

const open = async () => {
  await userEvent.click(trigger())
  const menu = await screen.findByRole('menu', { name: 'Account' })
  // The menu takes focus a frame after opening: a click before that would leave focus behind on close
  await waitFor(() => expect(menu).toHaveFocus())
  return menu
}
const item = (name: string | RegExp) => screen.getByRole('menuitem', { name })
// A frame between moving and clicking: see the same case in OrganizationSwitcher.test
const choose = async (element: HTMLElement) => {
  await userEvent.hover(element)
  await new Promise((resolve) => requestAnimationFrame(resolve))
  await userEvent.click(element)
}

describe('AccountMenu', () => {
  beforeEach(() => {
    vi.mocked(useIsMobile).mockReturnValue(false)
    Object.assign(state, { collapsed: false, language: 'ca', theme: 'system' })
    vi.clearAllMocks()
  })

  it('shows the name and the language on the sidebar button, and name and email in the menu', async () => {
    renderAccount()

    expect(trigger()).toHaveTextContent('Marta Soler')
    expect(trigger()).toHaveTextContent('Català')

    const menu = await open()
    expect(within(menu).getByText('Marta Soler')).toBeInTheDocument()
    expect(within(menu).getByText('marta@example.test')).toBeInTheDocument()
  })

  it('shortens a regional language on the button only', async () => {
    state.language = 'pt-BR'
    renderAccount()

    expect(trigger()).toHaveTextContent('Português BR')
    await open()
    expect(item(/^Language/)).toHaveTextContent('Português (Brasil)')
    expect(item(/^Language/)).toHaveAttribute('aria-haspopup', 'menu')
  })

  it('keeps only the avatar once collapsed, with the name still said', () => {
    state.collapsed = true
    renderAccount()

    expect(trigger()).toHaveAccessibleName('Account: profile, language, appearance and sign out. Marta Soler')
    expect(trigger()).not.toHaveTextContent('Català')
  })

  it.each([
    ['sidebar', SidebarAccount],
    ['top bar', TopBarAccount],
  ])('names the %s button after what it does and the person it shows', (_, Account) => {
    renderAccount(Account)

    expect(trigger()).toHaveAccessibleName(/^Account: .*\. Marta Soler/)
    expect(trigger()).toHaveAttribute('aria-expanded', 'false')
  })

  it('links to the profile page', async () => {
    renderAccount()
    await open()

    expect(item('My account')).toHaveAttribute('href', Routes.dashboard.profile)
  })

  it('applies a language, returns to the account and highlights "Language"', async () => {
    renderAccount()
    await open()
    await userEvent.click(item(/^Language/))

    const languages = await screen.findByRole('menu', { name: 'Language' })
    const rows = within(languages).getAllByRole('menuitemradio')
    expect(rows.map((row) => row.getAttribute('lang'))).toEqual(['ca', 'en', 'pt-br'])
    const current = within(languages).getByRole('menuitemradio', { name: 'Català' })
    expect(current).toHaveAttribute('aria-checked', 'true')
    await waitFor(() => expect(current).toHaveAttribute('data-highlighted'))

    await userEvent.click(within(languages).getByRole('menuitemradio', { name: 'English' }))

    expect(navigateToLanguage).toHaveBeenCalledWith('en')
    await waitFor(() => expect(item(/^Language/)).toHaveAttribute('data-highlighted'))
    await userEvent.keyboard('{Escape}')
  })

  it('returns to the account when the current language is chosen again', async () => {
    renderAccount()
    await open()
    await userEvent.click(item(/^Language/))

    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Català' }))

    expect(navigateToLanguage).not.toHaveBeenCalled()
    expect(screen.getByRole('menu', { name: 'Account' })).toBeInTheDocument()
  })

  it('comes back open on "Language" after the remount a language switch causes', async () => {
    const first = renderAccount()
    await open()
    await userEvent.click(item(/^Language/))
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'English' }))
    first.unmount()

    renderAccount()

    await screen.findByRole('menu', { name: 'Account' })
    await waitFor(() => expect(item(/^Language/)).toHaveAttribute('data-highlighted'))
  })

  it('steps back from the languages on Escape, then closes', async () => {
    renderAccount()
    const menu = await open()
    await userEvent.click(item(/^Language/))
    expect(item('Language. Back to the account')).toBeInTheDocument()

    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(item(/^Language/)).toHaveAttribute('data-highlighted'))
    expect(menu).toBeInTheDocument()

    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
    await waitFor(() => expect(trigger()).toHaveFocus())
  })

  it('marks the chosen appearance and sets another without closing', async () => {
    state.theme = 'dark'
    renderAccount()
    await open()
    const group = screen.getByRole('group', { name: 'Appearance' })
    const radio = (name: string) => within(group).getByRole('menuitemradio', { name })

    expect(radio('Dark')).toHaveAttribute('aria-checked', 'true')
    expect(radio('Automatic')).toHaveAttribute('title', 'Automatic')
    await userEvent.click(radio('Light'))

    expect(setTheme).toHaveBeenCalledWith('light')
    expect(screen.getByRole('menu', { name: 'Account' })).toBeInTheDocument()
  })

  // The arrow keys walk a menu's items only (jsdom cannot highlight by key, so the walk is checked in a browser)
  it('makes every row an item of the menu, the appearances and legal links included', async () => {
    renderAccount()
    const menu = await open()
    const rows = menu.querySelectorAll('[role^="menuitem"]')

    expect(Array.from(rows, (row) => row.getAttribute('aria-label') ?? row.textContent)).toEqual([
      'My account',
      'LanguageCatalà',
      'Automatic',
      'Light',
      'Dark',
      'Sign out',
      'Terms of service',
      'Privacy',
    ])
  })

  it('slides one indicator to the chosen appearance', async () => {
    state.theme = 'light'
    renderAccount()
    const menu = await open()

    const indicators = menu.querySelectorAll('[data-indicator]')
    expect(indicators).toHaveLength(1)
    expect(indicators[0]).toHaveAttribute('data-at', '1')
    expect(within(menu).getByRole('menuitemradio', { name: 'Light' })).toHaveAttribute('data-state', 'checked')
    expect(within(menu).getByRole('menuitemradio', { name: 'Dark' })).toHaveAttribute('data-state', 'unchecked')
  })

  it('tells the menu apart when the keys move the highlight and when a pointer does', async () => {
    renderAccount()
    const menu = await open()
    expect(menu).not.toHaveAttribute('data-keyboard')

    await userEvent.keyboard('{ArrowDown}')
    expect(menu).toHaveAttribute('data-keyboard')

    await userEvent.click(within(menu).getByRole('menuitemradio', { name: 'Dark' }))
    expect(menu).not.toHaveAttribute('data-keyboard')
  })

  it('signs out', async () => {
    renderAccount()
    await open()

    await choose(item('Sign out'))

    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1))
  })

  it('opens the legal pages in a new tab', async () => {
    renderAccount()
    await open()

    for (const [name, href] of [
      ['Terms of service', appEnv.TERMS_OF_SERVICE_URL],
      ['Privacy', appEnv.PRIVACY_POLICY_URL],
    ]) {
      expect(item(name)).toHaveAttribute('href', href)
      expect(item(name)).toHaveAttribute('target', '_blank')
      expect(item(name)).toHaveAttribute('rel', 'noopener noreferrer')
    }
  })

  it('leaves out a legal link with no address', async () => {
    renderAccount(SidebarAccount, { ...appEnv, TERMS_OF_SERVICE_URL: '' })
    await open()

    expect(screen.queryByRole('menuitem', { name: 'Terms of service' })).not.toBeInTheDocument()
    expect(item('Privacy')).toBeInTheDocument()
  })

  it('opens the same menu from the top bar avatar', async () => {
    renderAccount(TopBarAccount)
    expect(trigger()).toHaveAttribute('aria-haspopup', 'menu')

    await open()

    expect(item('My account')).toBeInTheDocument()
    expect(item(/^Language/)).toBeInTheDocument()
    expect(item('Sign out')).toBeInTheDocument()
  })

  describe('on a phone', () => {
    beforeEach(() => vi.mocked(useIsMobile).mockReturnValue(true))

    const openSheet = async () => {
      await userEvent.click(trigger())
      return screen.findByRole('dialog', { name: 'Account' })
    }

    it('is a sheet titled with the person, with a closing button', async () => {
      renderAccount(TopBarAccount)
      const sheet = await openSheet()

      expect(within(sheet).getByRole('heading', { name: 'Marta Soler' })).toBeInTheDocument()
      expect(within(sheet).getByText('marta@example.test')).toBeInTheDocument()
      expect(within(sheet).getByRole('link', { name: 'My account' })).toHaveAttribute('href', Routes.dashboard.profile)
      expect(within(sheet).getByRole('link', { name: 'Privacy' })).toHaveAttribute('target', '_blank')
      expect(within(sheet).getByRole('button', { name: 'Close' })).toBeInTheDocument()

      const appearance = within(sheet).getByRole('radiogroup', { name: 'Appearance' })
      expect(within(appearance).getByRole('radio', { name: 'Automatic' })).toHaveAttribute('aria-checked', 'true')
      await userEvent.click(within(appearance).getByRole('radio', { name: 'Dark' }))
      expect(setTheme).toHaveBeenCalledWith('dark')
    })

    it('swaps to the languages in place, with a way back and no closing button', async () => {
      renderAccount(TopBarAccount)
      await openSheet()

      await userEvent.click(screen.getByRole('button', { name: /^Language/ }))

      const sheet = screen.getByRole('dialog', { name: 'Language' })
      expect(within(sheet).queryByRole('button', { name: 'Close' })).not.toBeInTheDocument()
      await waitFor(() => expect(within(sheet).getByRole('radio', { name: 'Català' })).toHaveFocus())

      await userEvent.click(within(sheet).getByRole('button', { name: 'Language. Back to the account' }))
      await waitFor(() => expect(screen.getByRole('button', { name: /^Language/ })).toHaveFocus())
    })

    // Where focus lands is checked in a browser: the focus trap reads layout, which jsdom lacks
    it('comes back open after a language switch', async () => {
      const first = renderAccount(TopBarAccount)
      await openSheet()
      await userEvent.click(screen.getByRole('button', { name: /^Language/ }))
      await userEvent.click(screen.getByRole('radio', { name: 'English' }))
      first.unmount()

      renderAccount(TopBarAccount)

      expect(await screen.findByRole('dialog', { name: 'Account' })).toBeInTheDocument()
    })
  })
})
