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
const profile = { firstName: 'Marta', lastName: 'Soler', email: 'marta@example.test', organizations: [] }
const loading = { profile: false, auth: false, organization: false }

vi.mock('~components/Auth/useAuth', () => ({
  useAuth: () => ({
    bearedFetch: vi.fn(),
    isAuthLoading: loading.auth,
    currentAddress: loading.auth ? undefined : '0xabc',
  }),
}))
vi.mock('~src/queries/account', () => ({
  useProfile: () => ({ data: loading.profile ? undefined : profile, isLoading: loading.profile }),
}))
vi.mock('~src/queries/members', () => ({ useMembersCount: () => ({ total: loading.organization ? undefined : 340 }) }))
vi.mock('~components/Account/SaasAccountProvider', () => ({
  useSaasAccount: () => ({
    isLoading: loading.organization,
    // Its name is empty, not missing, until it is read
    organization: {
      address: '0xabc',
      account: { name: { default: loading.organization ? '' : 'Ateneu de Vallnova' }, avatar: '' },
    },
  }),
}))

const newVote = generatePath(Routes.processes.create)

const navigation: ShellNavigation = {
  home: { to: Routes.dashboard.base, label: 'Vocdoni, home' },
  action: { to: newVote, label: 'New vote', icon: AddIcon },
  main: [
    { id: 'home', label: 'Home', icon: HomeIcon, to: Routes.dashboard.base },
    { id: 'votes', label: 'Votes', icon: VoteIcon, to: Routes.dashboard.processes.base, count: 10 },
  ],
  foot: [{ id: 'organization', label: 'Organization and team', icon: HomeIcon, to: Routes.dashboard.settings.base }],
}

const Frame = ({ pathname = Routes.dashboard.base }: { pathname?: string }) => (
  <TestMemoryRouter initialEntries={[pathname]}>
    <ShellProvider>
      <HelpProvider>
        <Sidebar navigation={navigation} />
      </HelpProvider>
    </ShellProvider>
  </TestMemoryRouter>
)
const renderSidebar = (pathname?: string) => render(<Frame pathname={pathname} />)

// jsdom applies the base styles, where the sidebar is display:none, so every query includes hidden elements.
const rail = () => screen.getByLabelText('Main navigation')
const link = (name: string | RegExp) => within(rail()).getByRole('link', { name, hidden: true })
const button = (name: string | RegExp) => within(rail()).getByRole('button', { name, hidden: true })

describe('Sidebar', () => {
  beforeEach(() => {
    localStorage.clear()
    Object.assign(loading, { profile: false, auth: false, organization: false })
  })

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

  it('keeps the place of the organization and the account while they load, and offers no menu yet', () => {
    Object.assign(loading, { profile: true, organization: true })
    const { rerender } = renderSidebar()

    expect(button(/^Switch organization\./)).toBeDisabled()
    expect(button(/^Account: /)).toBeDisabled()

    Object.assign(loading, { profile: false, organization: false })
    rerender(<Frame />)
    expect(button(/^Switch organization\. .*Ateneu de Vallnova/)).toBeEnabled()
    expect(button(/^Account: .*Marta Soler/)).toBeEnabled()
  })

  // Anchored to the bottom: a row that came later would push the others up
  it.each(['profile', 'auth'] as const)('draws the foot at once, not before the %s is known', (missing) => {
    loading[missing] = true
    const { rerender } = renderSidebar()
    const foot = () => [
      within(rail()).queryByRole('link', { name: 'Organization and team', hidden: true }),
      within(rail()).queryByRole('button', { name: 'Help', hidden: true }),
    ]
    expect(foot()).toEqual([null, null])

    loading[missing] = false
    rerender(<Frame />)
    expect(foot()).not.toContain(null)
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
