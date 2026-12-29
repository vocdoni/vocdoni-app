import { generatePath } from 'react-router'
import { LocalStorageKeys } from '~constants'
import { Routes } from '~src/router/routes'
import { fireEvent, render, screen, TestMemoryRouter, within } from '~src/test-utils'
import { AddIcon, HomeIcon, VoteIcon } from '~theme/icons'
import { HelpProvider } from './HelpProvider'
import type { ShellNavigation } from './navigation'
import { ShellProvider } from './ShellProvider'
import { Sidebar } from './Sidebar'

vi.mock('~components/ui/useIsMobile', () => ({ useIsDesktop: () => true, useIsMobile: () => false }))
vi.mock('./SidebarAccount', () => ({ SidebarAccount: () => null }))
vi.mock('~components/Auth/useAuth', () => ({ useAuth: () => ({ bearedFetch: vi.fn() }) }))
vi.mock('~src/queries/account', () => ({ useProfile: () => ({ data: undefined }) }))
vi.mock('~src/queries/members', () => ({ useMembersCount: () => ({ total: 340 }) }))
vi.mock('~components/Account/SaasAccountProvider', () => ({
  useSaasAccount: () => ({ organization: { account: { name: { default: 'Ateneu de Vallnova' }, avatar: '' } } }),
}))

const newVote = generatePath(Routes.processes.create)

const navigation: ShellNavigation = {
  home: { to: Routes.dashboard.base, label: 'Vocdoni, home' },
  action: { to: newVote, label: 'New vote', icon: AddIcon },
  main: [
    { id: 'home', label: 'Home', icon: HomeIcon, to: Routes.dashboard.base },
    { id: 'votes', label: 'Votes', icon: VoteIcon, to: Routes.dashboard.processes.base, count: 10 },
  ],
  foot: [],
}

const renderSidebar = (pathname: string = Routes.dashboard.base) =>
  render(
    <TestMemoryRouter initialEntries={[pathname]}>
      <ShellProvider>
        <HelpProvider>
          <Sidebar navigation={navigation} />
        </HelpProvider>
      </ShellProvider>
    </TestMemoryRouter>
  )

// jsdom applies the base styles, where the sidebar is display:none, so every query includes hidden elements.
const rail = () => screen.getByLabelText('Main navigation')
const link = (name: string | RegExp) => within(rail()).getByRole('link', { name, hidden: true })
const button = (name: string) => within(rail()).getByRole('button', { name, hidden: true })

describe('Sidebar', () => {
  beforeEach(() => localStorage.clear())

  it('names the logo link after its destination', () => {
    renderSidebar()

    expect(link('Vocdoni, home')).toHaveAttribute('href', Routes.dashboard.base)
  })

  it('marks the current page and shows the counts', () => {
    renderSidebar(Routes.dashboard.processes.base)

    expect(link(/^Votes/)).toHaveAttribute('aria-current', 'page')
    expect(link(/^Votes/)).toHaveTextContent('10')
    expect(link('Home')).not.toHaveAttribute('aria-current')
  })

  it('collapses and expands from one button, and remembers it', () => {
    renderSidebar()
    expect(button('Hide the menu')).toHaveAttribute('aria-expanded', 'true')

    fireEvent.click(button('Hide the menu'))

    expect(button('Show the menu')).toHaveAttribute('aria-expanded', 'false')
    expect(localStorage.getItem(LocalStorageKeys.DashboardMenuReduced)).toBe('true')

    fireEvent.click(button('Show the menu'))
    expect(localStorage.getItem(LocalStorageKeys.DashboardMenuReduced)).toBe('false')
  })

  it('names collapsed rows by their label alone, with no count', () => {
    localStorage.setItem(LocalStorageKeys.DashboardMenuReduced, 'true')
    renderSidebar()

    expect(link('Votes')).not.toHaveTextContent('10')
    expect(link('Votes')).not.toHaveTextContent('Votes')
    expect(link('New vote')).toHaveAttribute('href', newVote)
    expect(rail()).toHaveTextContent('Ateneu de Vallnova')
  })
})
