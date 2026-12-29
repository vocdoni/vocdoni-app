import { Routes } from '~src/router/routes'
import { act, render, screen, TestMemoryRouter, within } from '~src/test-utils'
import LayoutDashboard from './LayoutDashboard'
import LayoutIntegrators from './LayoutIntegrators'

vi.mock('~components/ui/useIsMobile', () => ({ useIsDesktop: () => true, useIsMobile: () => false }))
vi.mock('~components/Auth/useAuth', () => ({ useAuth: () => ({ currentAddress: '0xabc', logout: vi.fn() }) }))
vi.mock('@vocdoni/react-components', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@vocdoni/react-components')>()),
  OrganizationProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))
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
vi.mock('~src/queries/votes', () => ({ useVotesCount: () => ({ data: 8 }) }))
vi.mock('~src/queries/wallet', () => ({ useWalletAccess: () => ({ canView: true }) }))
vi.mock('~components/Layout/NavigationPendingBar', () => ({ NavigationPendingBar: () => null }))
vi.mock('~components/Layout/AnnouncementBanner', () => ({ default: () => null }))

// Both apps share the frame and differ only in its navigation
it.each([
  [
    'admin',
    LayoutDashboard,
    Routes.dashboard.base,
    ['Vocdoni, home', 'New vote', 'Home', 'Votes8', 'Members340', 'Billing', 'Organization and team'],
  ],
  [
    'integrator',
    LayoutIntegrators,
    Routes.integrators.base,
    ['Overview', 'Overview', 'Managed organizations', 'API keys', 'Configuration'],
  ],
])('the %s app mounts the frame with its own navigation', async (_, Layout, path, links) => {
  await act(async () => {
    render(
      <TestMemoryRouter initialEntries={[path]}>
        <Layout />
      </TestMemoryRouter>
    )
  })
  // jsdom applies the base styles, where the sidebar is display:none
  const rail = within(screen.getByLabelText('Main navigation'))

  expect(rail.getAllByRole('link', { hidden: true }).map((link) => link.ariaLabel ?? link.textContent)).toEqual(links)
  expect(
    rail.getByRole('button', { name: /^Switch organization\. .*Ateneu de Vallnova/, hidden: true })
  ).toBeInTheDocument()
  expect(rail.getByRole('button', { name: 'Help', hidden: true })).toBeInTheDocument()
  expect(rail.getByRole('button', { name: /^Account: .*Marta Soler/, hidden: true })).toBeInTheDocument()
})
