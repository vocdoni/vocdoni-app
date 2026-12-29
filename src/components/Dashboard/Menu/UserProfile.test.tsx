import { render, screen, TestMemoryRouter } from '~src/test-utils'
import UserProfile from './UserProfile'

const shell = vi.hoisted(() => ({ collapsed: false }))

vi.mock('~components/Dashboard/Shell/ShellProvider', () => ({ useShell: () => shell }))

vi.mock('~components/Auth/useAuth', () => ({
  useAuth: () => ({ logout: vi.fn() }),
}))

vi.mock('~src/queries/account', () => ({
  useProfile: () => ({ data: { firstName: 'Jane', lastName: 'Doe' } }),
}))

vi.mock('~components/Account/SaasAccountProvider', () => ({
  useSaasAccount: () => ({ organization: { account: { avatar: '' } } }),
}))

vi.mock('./OrganizationSwitcher', () => ({
  OrganizationSwitcher: () => <div>Org Switcher</div>,
}))

vi.mock('~components/Layout/ColorModeSwitcher', () => ({
  AppearanceSegment: () => <div>Theme</div>,
}))

vi.mock('~components/Navbar/LanguagesList', () => ({
  LanguageListDashboard: () => <div>Languages</div>,
}))

describe('UserProfile', () => {
  const renderProfile = () =>
    render(
      <TestMemoryRouter>
        <UserProfile />
      </TestMemoryRouter>
    )

  beforeEach(() => {
    shell.collapsed = false
  })

  it('renders profile name', () => {
    renderProfile()

    expect(screen.getAllByText('Jane')[0]).toBeInTheDocument()
  })

  it('names the menu trigger after its visible text', () => {
    renderProfile()

    expect(screen.getByRole('button', { name: /Jane/ })).toBeInTheDocument()
  })

  it('keeps the "User menu" label when the sidebar is collapsed', () => {
    shell.collapsed = true
    renderProfile()

    expect(screen.getByRole('button', { name: 'User menu' })).toBeInTheDocument()
  })
})
