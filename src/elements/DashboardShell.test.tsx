import type { ShellNavigation } from '~components/Dashboard/Shell/navigation'
import { LocalStorageKeys } from '~constants'
import { Routes } from '~src/router/routes'
import { act, fireEvent, render, screen, TestMemoryRouter, waitFor, within } from '~src/test-utils'
import { AddIcon, ChatIcon, HomeIcon, VoteIcon } from '~theme/icons'
import DashboardShell from './DashboardShell'

const mockUseIsDesktop = vi.fn(() => false)

vi.mock('~components/ui/useIsMobile', () => ({
  useIsDesktop: () => mockUseIsDesktop(),
  useIsMobile: () => !mockUseIsDesktop(),
}))

vi.mock('~components/Auth/useAuth', () => ({
  useAuth: () => ({ currentAddress: '0xabc', logout: vi.fn() }),
}))

vi.mock('@vocdoni/react-components', async () => {
  const actual = await vi.importActual<typeof import('@vocdoni/react-components')>('@vocdoni/react-components')
  return { ...actual, OrganizationProvider: ({ children }: { children: React.ReactNode }) => <>{children}</> }
})

vi.mock('~components/Organization/OrganizationGate', () => ({
  OrganizationGate: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

vi.mock('~components/Account/SaasAccountProvider', () => ({
  useSaasAccount: () => ({ organization: { account: { name: { default: 'Ateneu de Vallnova' }, avatar: '' } } }),
}))

vi.mock('~src/queries/account', () => ({
  useProfile: () => ({ data: { firstName: 'Marta', lastName: 'Soler', email: 'marta@example.org' } }),
}))

vi.mock('~src/queries/members', () => ({ useMembersCount: () => ({ total: 340 }) }))

vi.mock('~components/SupportChat', () => ({ default: () => null }))
// The pending bar reads the data router's navigation, which the memory router here does not have
vi.mock('~components/Layout/NavigationPendingBar', () => ({ NavigationPendingBar: () => null }))
vi.mock('~components/Layout/AnnouncementBanner', () => ({ default: () => null }))

const navigation: ShellNavigation = {
  home: { to: Routes.dashboard.base, label: 'Vocdoni, home' },
  action: { to: '/admin/processes/create', label: 'New vote', icon: AddIcon },
  main: [
    { id: 'home', label: 'Home', icon: HomeIcon, to: Routes.dashboard.base },
    { id: 'votes', label: 'Votes', icon: VoteIcon, to: Routes.dashboard.processes.base, count: 10 },
  ],
  foot: [{ id: 'help', label: 'Help', icon: ChatIcon, to: Routes.dashboard.settings.support, match: [] }],
}

const Frame = ({ model = navigation }: { model?: ShellNavigation }) => (
  <TestMemoryRouter initialEntries={[Routes.dashboard.base]}>
    <DashboardShell navigation={model} />
  </TestMemoryRouter>
)

// The frame's menus start their machines in a microtask after mount; flush it inside act.
const renderShell = async (model?: ShellNavigation) => {
  let view!: ReturnType<typeof render>
  await act(async () => {
    view = render(<Frame model={model} />)
  })
  return view
}

const menuButton = () => screen.getByRole('button', { name: 'Open the menu' })
const openDrawer = () => {
  fireEvent.click(menuButton())
  return screen.findByRole('dialog', { name: 'Menu' })
}
const drawerClosed = () => waitFor(() => expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument())

describe('DashboardShell', () => {
  beforeEach(() => {
    mockUseIsDesktop.mockReturnValue(false)
    localStorage.clear()
  })

  it('shows the top bar with the menu button, the organization and the account below lg', async () => {
    await renderShell()
    const topBar = screen.getByRole('banner')
    expect(topBar).toBeVisible()
    expect(within(topBar).getByRole('button', { name: 'Open the menu' })).toHaveAttribute('aria-expanded', 'false')
    expect(within(topBar).getByRole('button', { name: 'Open the menu' })).toHaveAttribute('aria-haspopup', 'dialog')
    expect(within(topBar).getByText('Ateneu de Vallnova')).toBeInTheDocument()
    expect(within(topBar).getByRole('button', { name: /^Account: profile/ })).toBeInTheDocument()
  })

  it('keeps the sidebar out of view below lg', async () => {
    await renderShell()
    // jsdom applies the base styles, where the sidebar is display:none: its links are not reachable.
    expect(screen.queryByRole('link', { name: 'Home' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Home', hidden: true })).not.toBeVisible()
  })

  it('opens the navigation drawer from the menu button and closes it with Escape', async () => {
    await renderShell()
    const button = menuButton()
    // The open drawer hides the rest of the page from assistive technology, so the button is held from before.
    const drawer = await openDrawer()
    expect(button).toHaveAttribute('aria-expanded', 'true')
    const nav = within(drawer).getByRole('navigation', { name: 'Main navigation' })
    expect(within(nav).getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav).getByRole('link', { name: /^Votes/ })).toHaveTextContent('10')
    expect(within(nav).getByRole('link', { name: 'Help' })).toBeInTheDocument()

    // Focus moves into the drawer once it traps it; only then does it listen for Escape.
    await waitFor(() => expect(drawer).toContainElement(document.activeElement as HTMLElement))
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Escape' })
    await drawerClosed()
    expect(button).toHaveAttribute('aria-expanded', 'false')
  })

  it('heads the drawer with the logo and the new vote, and keeps the organization and the account out', async () => {
    await renderShell()
    const drawer = await openDrawer()

    expect(within(drawer).getByRole('link', { name: 'Vocdoni, home' })).toHaveAttribute('href', Routes.dashboard.base)
    expect(within(drawer).getByRole('link', { name: 'New vote' })).toHaveAttribute('href', '/admin/processes/create')
    expect(within(drawer).queryByText('Ateneu de Vallnova')).not.toBeInTheDocument()
    expect(within(drawer).queryByRole('button', { name: /Marta|User menu/ })).not.toBeInTheDocument()
  })

  it('has no new vote in the drawer of an app without that action', async () => {
    await renderShell({ ...navigation, action: undefined })
    const drawer = await openDrawer()

    expect(within(drawer).queryByRole('link', { name: 'New vote' })).not.toBeInTheDocument()
  })

  it('closes the drawer from its close button', async () => {
    await renderShell()
    const drawer = await openDrawer()

    fireEvent.click(within(drawer).getByRole('button', { name: 'Close the menu' }))
    await drawerClosed()
  })

  it('closes the drawer after navigating to another section', async () => {
    await renderShell()
    const drawer = await openDrawer()

    fireEvent.click(within(drawer).getByRole('link', { name: /^Votes/ }))
    await drawerClosed()
  })

  // The path does not change, so only the activation itself can close the drawer.
  it.each(['Home', 'Vocdoni, home'])('closes the drawer from the link of the current page (%s)', async (name) => {
    await renderShell()
    const drawer = await openDrawer()

    fireEvent.click(within(drawer).getByRole('link', { name }))
    await drawerClosed()
  })

  it('closes the drawer once the screen reaches lg', async () => {
    const { rerender } = await renderShell()
    await openDrawer()

    mockUseIsDesktop.mockReturnValue(true)
    await act(async () => {
      rerender(<Frame />)
    })
    await drawerClosed()
  })

  it('collapses only the sidebar: below lg the drawer keeps the full menu', async () => {
    localStorage.setItem(LocalStorageKeys.DashboardMenuReduced, 'true')
    await renderShell()
    const drawer = await openDrawer()

    expect(within(drawer).getByRole('link', { name: /^Votes/ })).toHaveTextContent('Votes10')
    expect(within(drawer).getByRole('link', { name: 'New vote' })).toHaveTextContent('New vote')
  })

  it('collapses the sidebar from lg when the stored preference says so', async () => {
    localStorage.setItem(LocalStorageKeys.DashboardMenuReduced, 'true')
    mockUseIsDesktop.mockReturnValue(true)
    await renderShell()
    expect(screen.getByLabelText('Show the menu')).toBeInTheDocument()
  })
})
