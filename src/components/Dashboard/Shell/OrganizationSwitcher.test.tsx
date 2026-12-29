import userEvent from '@testing-library/user-event'
import { useIsMobile } from '~components/ui/useIsMobile'
import { Routes } from '~routes'
import { createTestI18n, render, renderWithProviders, screen, TestMemoryRouter, waitFor } from '~src/test-utils'
import { SidebarOrganization } from './SidebarOrganization'
import { TopBarOrganization } from './TopBarOrganization'

const state = vi.hoisted(() => ({
  currentAddress: '0xAteneu',
  memberships: [] as { isIntegrator: boolean; organization: { address: string; managedBy?: string } }[],
  names: {} as Record<string, string>,
  totals: {} as Record<string, number>,
}))
const select = vi.hoisted(() => vi.fn())
const bearedFetch = vi.hoisted(() => vi.fn())

vi.mock('~components/ui/useIsMobile', () => ({ useIsMobile: vi.fn(), useIsDesktop: () => true }))
vi.mock('./ShellProvider', () => ({ useShell: () => ({ collapsed: false }) }))
vi.mock('./useSelectOrganization', () => ({ useSelectOrganization: () => select }))
vi.mock('~components/Auth/useAuth', () => ({
  useAuth: () => ({ currentAddress: state.currentAddress, bearedFetch }),
}))
vi.mock('~src/queries/account', () => ({
  useProfile: () => ({ data: { organizations: state.memberships } }),
}))
vi.mock('~components/Account/SaasAccountProvider', () => ({
  useSaasAccount: () => ({ organization: { account: { name: { default: 'Ateneu de Vallnova' }, avatar: '' } } }),
}))
vi.mock('@vocdoni/react-components', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@vocdoni/react-components')>()),
  useOrganization: () => ({ organization: { address: state.currentAddress } }),
}))
vi.mock('~src/providers/ApiClientProvider', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~src/providers/ApiClientProvider')>()),
  useApiClient: () => ({
    client: {
      organizations: {
        get: async (address: string) => {
          if (!state.names[address]) throw new Error('unknown')
          return { name: { default: state.names[address] } }
        },
      },
    },
  }),
}))

const membership = (address: string, extra: { isIntegrator?: boolean; managedBy?: string } = {}) => ({
  isIntegrator: !!extra.isIntegrator,
  organization: { address, managedBy: extra.managedBy },
})

const renderSwitcher = (Switcher = SidebarOrganization) =>
  render(
    <TestMemoryRouter>
      <Switcher />
    </TestMemoryRouter>
  )

const trigger = () => screen.getByRole('button', { name: /^Switch organization\. / })
const open = async () => {
  await userEvent.click(trigger())
  const menu = await screen.findByRole('menu', { name: 'Your organizations' })
  // The menu takes focus a frame after opening: a click before that would leave focus behind on close
  await waitFor(() => expect(menu).toHaveFocus())
  return menu
}
const row = (name: RegExp) => screen.getByRole('menuitemradio', { name })
const fetchedCounts = () => bearedFetch.mock.calls.map(([url]) => String(url))

describe('OrganizationSwitcher', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useIsMobile).mockReturnValue(false)
    state.currentAddress = '0xAteneu'
    state.memberships = [
      membership('0xateneu'),
      membership('0xcoral'),
      membership('0xmanaged', { managedBy: '0xateneu' }),
      membership('0xnew'),
      membership('0xbroken'),
    ]
    state.names = { '0xateneu': 'Ateneu de Vallnova', '0xcoral': 'Coral Vallnova', '0xnew': 'Club Vallnova' }
    state.totals = { '0xateneu': 340, '0xcoral': 1, '0xnew': 0 }
    bearedFetch.mockImplementation(async (url: string) => {
      const address = Object.keys(state.totals).find((a) => url.toLowerCase().includes(`/${a}/`))
      if (!address) throw new Error('forbidden')
      return { members: [], pagination: { totalItems: state.totals[address] } }
    })
  })

  it.each([
    ['sidebar', SidebarOrganization],
    ['top bar', TopBarOrganization],
  ])('names the %s button after what it does and the organization it shows', (_, Switcher) => {
    renderSwitcher(Switcher)

    expect(trigger()).toHaveAccessibleName(/^Switch organization\. .*Ateneu de Vallnova/)
    expect(trigger()).toHaveAttribute('aria-expanded', 'false')
  })

  it('starts on the current organization when a key opens it', async () => {
    state.currentAddress = '0xCoral'
    renderSwitcher()
    trigger().focus()
    await userEvent.keyboard('{Enter}')

    await waitFor(() => expect(row(/Coral|0xcoral/)).toHaveAttribute('data-highlighted'))
    expect(row(/Coral|0xcoral/)).toHaveAttribute('aria-checked', 'true')
  })

  it('lists the organizations, the current one checked, without the managed ones', async () => {
    renderSwitcher()
    await open()

    await waitFor(() => expect(row(/Coral Vallnova/)).toBeInTheDocument())
    expect(row(/Ateneu de Vallnova/)).toHaveAttribute('aria-checked', 'true')
    expect(row(/Coral Vallnova/)).toHaveAttribute('aria-checked', 'false')
    expect(screen.getAllByRole('menuitemradio')).toHaveLength(4)
    expect(screen.queryByText('0xmanaged')).not.toBeInTheDocument()
    // The name that can't be read stays the address
    expect(row(/0xbroken/)).toBeInTheDocument()
  })

  it('reads other organizations’ totals only once opened, and notes each row', async () => {
    renderSwitcher()
    await waitFor(() => expect(trigger()).toHaveTextContent('340 members'))
    expect(fetchedCounts().some((url) => url.includes('0xcoral'))).toBe(false)

    await open()

    await waitFor(() => expect(row(/Coral Vallnova/)).toHaveTextContent('1 member'))
    expect(row(/Ateneu/)).toHaveTextContent('340 members')
    expect(row(/Club Vallnova/)).toHaveTextContent('New organization')
    expect(row(/0xbroken/)).not.toHaveTextContent(/member|New organization/)
  })

  it('lets the translation place the number, which the sidebar sets apart in figures', async () => {
    const i18nInstance = await createTestI18n({
      resources: {
        en: { common: { organization_menu: { members_other: 'Members: <figure>{{count, number}}</figure>' } } },
      },
      useReactI18next: true,
    })
    state.totals['0xateneu'] = 1340
    renderWithProviders(
      <TestMemoryRouter>
        <SidebarOrganization />
      </TestMemoryRouter>,
      { i18nInstance }
    )

    expect(await screen.findByText('1,340')).toBeInTheDocument()
    expect(screen.getByRole('button')).toHaveTextContent('Members: 1,340')
    expect(screen.getByRole('button')).not.toHaveTextContent('<figure>')
  })

  it('switches with the membership’s integrator flag and tags integrators', async () => {
    state.memberships = [membership('0xateneu'), membership('0xcoral', { isIntegrator: true })]
    renderSwitcher()
    await open()
    expect(row(/Coral|0xcoral/)).toHaveTextContent('API')
    // Its members are in the organizations it manages, so its own count says nothing
    expect(fetchedCounts().some((url) => url.includes('0xcoral'))).toBe(false)

    // A frame between moving and clicking: see the next case
    await userEvent.hover(row(/Coral|0xcoral/))
    await new Promise((resolve) => requestAnimationFrame(resolve))
    await userEvent.click(row(/Coral|0xcoral/))

    await waitFor(() => expect(select).toHaveBeenCalledWith(state.memberships[1].organization, true))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    await waitFor(() => expect(trigger()).toHaveFocus())
  })

  it('says nothing of members under an integrator organization', async () => {
    state.memberships = [membership('0xateneu', { isIntegrator: true })]
    state.totals['0xateneu'] = 0
    renderSwitcher()
    await open()
    await waitFor(() => expect(fetchedCounts()).not.toHaveLength(0))
    await waitFor(() => expect(row(/Ateneu/)).toBeInTheDocument())

    expect(trigger()).not.toHaveTextContent('New organization')
    expect(row(/Ateneu|0xateneu/)).not.toHaveTextContent('New organization')
  })

  it('only closes when the current organization is chosen', async () => {
    renderSwitcher()
    await open()

    // A frame between moving and clicking, as a person leaves: Ark focuses the menu a frame after the pointer moves
    await userEvent.hover(row(/Ateneu/))
    await new Promise((resolve) => requestAnimationFrame(resolve))
    await userEvent.click(row(/Ateneu/))

    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
    await waitFor(() => expect(trigger()).toHaveFocus())
    expect(select).not.toHaveBeenCalled()
  })

  it('links to creating an organization, except inside an integrator one', async () => {
    const { unmount } = renderSwitcher()
    await open()
    expect(screen.getByRole('menuitem', { name: 'Create a new organization' })).toHaveAttribute(
      'href',
      Routes.dashboard.organizationCreate
    )
    unmount()

    state.memberships = [membership('0xateneu', { isIntegrator: true })]
    renderSwitcher()
    await open()
    expect(screen.queryByRole('menuitem', { name: 'Create a new organization' })).not.toBeInTheDocument()
  })

  it('opens a dropdown from the top bar on a tablet', async () => {
    renderSwitcher(TopBarOrganization)
    expect(trigger()).toHaveAttribute('aria-haspopup', 'menu')

    await open()

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('opens a sheet from the top bar on a phone, with a Close button', async () => {
    vi.mocked(useIsMobile).mockReturnValue(true)
    renderSwitcher(TopBarOrganization)

    await userEvent.click(trigger())

    expect(await screen.findByRole('dialog', { name: 'Your organizations' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /Ateneu/ })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('link', { name: 'Create a new organization' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })
})
