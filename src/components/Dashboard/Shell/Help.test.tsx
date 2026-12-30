import { useEffect } from 'react'
import { useNavigate } from 'react-router'
import { setCookieConsent } from '~components/Cookies/utils'
import { useToast } from '~components/Toast'
import { SessionStorageKeys } from '~constants'
import { Routes } from '~src/router/routes'
import {
  act,
  createTestMemoryRouter,
  fireEvent,
  render,
  screen,
  TestMemoryRouter,
  TestRouterProvider,
  within,
} from '~src/test-utils'
import DashboardShell from '~src/elements/DashboardShell'
import RouteError from '~src/elements/Error'
import { reportAppError } from '~utils/app-errors'
import type { ShellNavigation } from './navigation'

const mockUseIsDesktop = vi.fn(() => true)
const bearedFetchMock = vi.fn()

vi.mock('~components/ui/useIsMobile', () => ({
  useIsDesktop: () => mockUseIsDesktop(),
  useIsMobile: () => !mockUseIsDesktop(),
}))
const auth = { currentAddress: '0xabc' as string | undefined }

vi.mock('~components/Auth/useAuth', () => ({
  useAuth: () => ({ ...auth, logout: vi.fn(), bearedFetch: bearedFetchMock }),
}))
vi.mock('@vocdoni/react-components', async () => {
  const actual = await vi.importActual<typeof import('@vocdoni/react-components')>('@vocdoni/react-components')
  return { ...actual, OrganizationProvider: ({ children }: { children: React.ReactNode }) => <>{children}</> }
})
vi.mock('~components/Organization/OrganizationGate', () => ({
  OrganizationGate: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))
vi.mock('~components/Account/SaasAccountProvider', () => ({
  useSaasAccount: () => ({ organization: { account: { name: { default: 'Ateneu' }, avatar: '' } } }),
}))
vi.mock('~src/queries/account', () => ({
  useProfile: () => ({ data: { firstName: 'Marta', lastName: 'Soler', email: 'marta@example.org' } }),
}))
vi.mock('~src/queries/members', () => ({ useMembersCount: () => ({ total: 340 }) }))
vi.mock('~components/Layout/NavigationPendingBar', () => ({ NavigationPendingBar: () => null }))
vi.mock('~components/Layout/AnnouncementBanner', () => ({ default: () => null }))
vi.mock('@calcom/embed-react', () => ({ default: () => <div>CalEmbed</div>, getCalApi: vi.fn(async () => vi.fn()) }))

const navigation: ShellNavigation = { home: { to: Routes.dashboard.base, label: 'Vocdoni, home' }, main: [], foot: [] }

let toast: ReturnType<typeof useToast>
let navigate: ReturnType<typeof useNavigate>
const Grab = () => {
  const currentToast = useToast()
  const currentNavigate = useNavigate()
  useEffect(() => {
    toast = currentToast
    navigate = currentNavigate
  })
  return null
}

const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

const renderShell = async (options?: Parameters<typeof render>[1]) => {
  await act(async () => {
    render(
      <TestMemoryRouter initialEntries={[Routes.dashboard.base]}>
        <Grab />
        <DashboardShell navigation={navigation} />
      </TestMemoryRouter>,
      options
    )
  })
  await advance(50)
}

// The sidebar's row. jsdom applies no media query, so the sidebar is display:none and is queried as hidden.
const rail = () => screen.getByLabelText('Main navigation')
const row = () => within(rail()).getByRole('button', { name: /^Help/, hidden: true })
const panel = () => screen.queryByRole('dialog', { name: 'Vocdoni help' })
const bubble = () => screen.queryByText('Need help?')
// The bubble floats in the sidebar, so its buttons are the tab stops after the sidebar's own
const nudge = (name: string | RegExp) => within(rail()).getByRole('button', { name, hidden: true })
const press = async (element: HTMLElement) => {
  await act(async () => {
    fireEvent.click(element)
  })
  await advance(50)
}

describe('Help in the frame', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    mockUseIsDesktop.mockReturnValue(true)
    auth.currentAddress = '0xabc'
    localStorage.clear()
    sessionStorage.clear()
    // The cookie banner has been answered: unanswered, it holds the bubble back
    setCookieConsent(false)
    bearedFetchMock.mockReset().mockResolvedValue(undefined)
  })

  afterEach(async () => {
    await act(async () => {
      toast.closeAll()
      await vi.advanceTimersByTimeAsync(1_000)
    })
    vi.useRealTimers()
  })

  it('opens the panel from the row, focuses the field and gives focus back on close', async () => {
    await renderShell()
    expect(row()).toHaveAccessibleName('Help')
    expect(row()).toHaveAttribute('aria-haspopup', 'dialog')
    expect(row()).toHaveAttribute('aria-expanded', 'false')
    expect(panel()).not.toBeInTheDocument()

    await press(row())
    expect(row()).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('textbox', { name: 'Your message' })).toHaveFocus()

    await press(within(panel()!).getByRole('button', { name: 'Close' }))
    expect(panel()).not.toBeInTheDocument()
    expect(row()).toHaveFocus()
  })

  it('closes with Escape', async () => {
    await renderShell()
    await press(row())
    await act(async () => {
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    })
    await advance(50)

    expect(panel()).not.toBeInTheDocument()
    expect(row()).toHaveFocus()
  })

  it('keeps the panel under the call booking it opens', async () => {
    await renderShell({ appEnv: { CALCOM_EVENT_SLUG: 'team/vocdoni/30min' } })
    await press(row())
    await press(within(panel()!).getByRole('button', { name: 'Book a call' }))
    const booker = screen.getByRole('dialog', { name: 'Schedule a call' })
    await advance(500)
    await act(async () => {
      fireEvent.pointerDown(within(booker).getByRole('button', { name: 'Close' }))
      fireEvent.click(within(booker).getByRole('button', { name: 'Close' }))
    })
    await advance(500)

    expect(screen.queryByRole('dialog', { name: 'Schedule a call' })).not.toBeInTheDocument()
    expect(panel()).toBeInTheDocument()
  })

  it('has no floating support button', async () => {
    await renderShell()

    expect(screen.queryByRole('button', { name: /support chat/i })).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /^Help/, hidden: true })).toHaveLength(1)
  })

  it('keeps the draft when the panel is closed and opened again', async () => {
    await renderShell()
    await press(row())
    fireEvent.change(screen.getByRole('textbox', { name: 'Your message' }), { target: { value: 'Half written' } })
    await press(row())
    await press(row())

    expect(screen.getByRole('textbox', { name: 'Your message' })).toHaveValue('Half written')
  })

  it('nudges after 30 seconds', async () => {
    await renderShell()
    await advance(29_900)
    expect(bubble()).not.toBeInTheDocument()

    await advance(100)
    expect(bubble()).toBeInTheDocument()
    expect(row()).toHaveAccessibleName('Help. Need help?')
  })

  it('takes the bubble away after 12 seconds and keeps the dot', async () => {
    await renderShell()
    await advance(30_000)
    await advance(12_100)

    expect(bubble()).not.toBeInTheDocument()
    expect(row()).toHaveAccessibleName('Help. Need help?')
  })

  it('holds the bubble under an unanswered cookie banner, and gives it its 12 seconds once answered', async () => {
    document.cookie = 'vocdoni-cookie-consent=; Max-Age=0; path=/'
    localStorage.clear()
    await renderShell()
    await advance(30_100)

    expect(bubble()).not.toBeInTheDocument()
    expect(row()).toHaveAccessibleName('Help. Need help?')

    await advance(20_000)
    act(() => setCookieConsent(false))
    await advance(11_900)
    expect(bubble()).toBeInTheDocument()

    await advance(200)
    expect(bubble()).not.toBeInTheDocument()
    expect(row()).toHaveAccessibleName('Help. Need help?')
  })

  it('nudges when an error toast is shown, and not for other toasts', async () => {
    await renderShell()
    // The toast's own machine updates after the call, so the timers run inside the same act.
    const show = (status: 'success' | 'error') =>
      act(async () => {
        toast({ title: status, status })
        await vi.advanceTimersByTimeAsync(100)
      })
    await show('success')
    expect(bubble()).not.toBeInTheDocument()

    await show('error')
    expect(bubble()).toBeInTheDocument()
  })

  it('never nudges while the panel is open, and opening it clears the dot', async () => {
    await renderShell()
    await press(row())
    await act(async () => reportAppError())
    await advance(30_000)

    expect(bubble()).not.toBeInTheDocument()
    await press(row())
    expect(row()).toHaveAccessibleName('Help')
  })

  it('drops the timed nudge once help has been opened, but still nudges on an error', async () => {
    await renderShell()
    await press(row())
    await press(row())
    await advance(31_000)
    expect(bubble()).not.toBeInTheDocument()
    expect(row()).toHaveAccessibleName('Help')

    await act(async () => reportAppError())
    await advance(50)
    expect(bubble()).toBeInTheDocument()
  })

  it('does not nudge for an error toast where nothing in the app failed', async () => {
    await renderShell()
    await act(async () => {
      toast({ title: 'Offline', status: 'error', appFailure: false })
      await vi.advanceTimersByTimeAsync(100)
    })

    expect(screen.getByText('Offline')).toBeInTheDocument()
    expect(bubble()).not.toBeInTheDocument()
  })

  it.each([
    ['sidebar', true],
    ['drawer', false],
  ])('has no help at all in the %s without a selected organization', async (_, desktop) => {
    mockUseIsDesktop.mockReturnValue(desktop)
    auth.currentAddress = undefined
    await renderShell()
    if (!desktop) await press(screen.getByRole('button', { name: 'Open the menu' }))
    await act(async () => reportAppError())
    await advance(31_000)

    expect(screen.queryByRole('button', { name: /^Help/, hidden: true })).not.toBeInTheDocument()
    expect(bubble()).not.toBeInTheDocument()
    expect(panel()).not.toBeInTheDocument()
  })

  it('opens the panel from the bubble', async () => {
    await renderShell()
    await advance(30_000)
    await press(nudge(/^Need help\?/))

    expect(panel()).toBeInTheDocument()
    expect(bubble()).not.toBeInTheDocument()
    expect(row()).toHaveAccessibleName('Help')
  })

  it('stays quiet for the session after "Not now"', async () => {
    await renderShell()
    await advance(30_000)
    await press(nudge('Not now'))

    expect(bubble()).not.toBeInTheDocument()
    expect(row()).toHaveAccessibleName('Help')
    expect(row()).toHaveFocus()
    expect(sessionStorage.getItem(SessionStorageKeys.HelpNudgeDismissed)).toBe('true')

    await act(async () => reportAppError())
    await advance(50)
    expect(bubble()).not.toBeInTheDocument()
  })

  it('stays quiet after a reload in the same session', async () => {
    sessionStorage.setItem(SessionStorageKeys.HelpNudgeDismissed, 'true')
    await renderShell()
    await advance(31_000)
    await act(async () => reportAppError())
    await advance(50)

    expect(bubble()).not.toBeInTheDocument()
    expect(row()).toHaveAccessibleName('Help')
  })

  // The page fails while the frame is mounting, so the nudge must be listening by then
  it('nudges when a page of the dashboard fails to render', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const Broken = () => {
      throw new Error('boom')
    }
    const router = createTestMemoryRouter(
      [
        {
          path: Routes.dashboard.base,
          element: (
            <>
              <Grab />
              <DashboardShell navigation={navigation} />
            </>
          ),
          children: [{ index: true, element: <Broken />, errorElement: <RouteError /> }],
        },
      ],
      { initialEntries: [Routes.dashboard.base] }
    )
    await act(async () => {
      render(<TestRouterProvider router={router} />)
    })
    await advance(50)

    expect(bubble()).toBeInTheDocument()
    quiet.mockRestore()
  })

  it('starts clean once another organization is selected', async () => {
    await renderShell()
    await press(row())
    fireEvent.change(screen.getByRole('textbox', { name: 'Your message' }), { target: { value: 'For the first' } })
    await press(within(panel()!).getByRole('button', { name: 'Send' }))
    expect(within(panel()!).getByText('For the first')).toBeInTheDocument()

    auth.currentAddress = '0xdef'
    await press(row())
    await press(row())

    expect(within(panel()!).queryByText('For the first')).not.toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Your message' })).toHaveValue('')
  })

  it('has no nudge below lg', async () => {
    mockUseIsDesktop.mockReturnValue(false)
    await renderShell()
    await advance(30_000)

    expect(bubble()).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Help. Need help?', hidden: true })).not.toBeInTheDocument()
  })

  it.each([
    ['closes the dialog below lg', false],
    ['keeps the panel from lg', true],
  ])('%s when the page changes', async (_, desktop) => {
    mockUseIsDesktop.mockReturnValue(desktop)
    await renderShell()
    if (desktop) await press(row())
    else {
      await press(screen.getByRole('button', { name: 'Open the menu' }))
      await press(within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('button', { name: 'Help' }))
    }
    expect(panel()).toBeInTheDocument()

    await act(async () => navigate(Routes.dashboard.profile))
    await advance(500)

    if (desktop) expect(panel()).toBeInTheDocument()
    else expect(panel()).not.toBeInTheDocument()
  })

  it('closes the drawer and opens help in a dialog below lg', async () => {
    mockUseIsDesktop.mockReturnValue(false)
    await renderShell()
    const menu = screen.getByRole('button', { name: 'Open the menu' })
    await press(menu)
    await press(within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('button', { name: 'Help' }))
    await advance(500)

    expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument()
    expect(panel()).toBeInTheDocument()

    await press(within(panel()!).getByRole('button', { name: 'Close' }))
    await advance(500)
    expect(panel()).not.toBeInTheDocument()
    expect(menu).toHaveFocus()
  })
})
