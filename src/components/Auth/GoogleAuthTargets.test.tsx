// src/components/Auth/GoogleAuthTargets.test.tsx
import { Outlet } from 'react-router'
import { createTestMemoryRouter, render, TestRouterProvider } from '~src/test-utils'
import { Routes } from '~src/router/routes'
import SignUp from './SignUp'
import IntegratorsSignin from '~elements/integrators/signin'
import IntegratorsSignup from '~elements/integrators/signup'

const googleProps = vi.fn()
vi.mock('~components/Auth/GoogleAuth', () => ({ default: (p: unknown) => (googleProps(p), null) }))
vi.mock('./GoogleAuth', () => ({ default: (p: unknown) => (googleProps(p), null) }))

vi.mock('~components/Auth/useAuth', () => ({
  useAuth: () => ({
    login: { mutateAsync: vi.fn(), reset: vi.fn() },
    register: { isPending: false, isSuccess: false, mutate: vi.fn(), reset: vi.fn() },
  }),
}))
vi.mock('~components/AnalyticsProvider', () => ({ useAnalytics: () => ({ trackEvent: vi.fn() }) }))
vi.mock('~src/queries/account', () => ({
  useSignupFromInvite: () => ({ isPending: false, isSuccess: false, mutate: vi.fn() }),
}))
vi.mock('~src/app-env', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/app-env')>()
  return { ...actual, useAppEnv: () => ({ PRIVACY_POLICY_URL: '', TERMS_OF_SERVICE_URL: '' }) }
})

const outletContext = { setTitle: vi.fn(), setSubtitle: vi.fn() }

const renderWithOutlet = (element: React.ReactNode, path: string) => {
  const router = createTestMemoryRouter(
    [{ path: '/', element: <Outlet context={outletContext} />, children: [{ path: '*', element: <>{element}</> }] }],
    { initialEntries: [path] }
  )
  return render(<TestRouterProvider router={router} />)
}

beforeEach(() => {
  googleProps.mockClear()
  outletContext.setTitle.mockClear()
  outletContext.setSubtitle.mockClear()
})

describe('GoogleAuth return targets', () => {
  it('integrators signin passes registeredRoute to Google button', () => {
    renderWithOutlet(<IntegratorsSignin />, '/signin')
    expect(googleProps).toHaveBeenCalledWith(expect.objectContaining({ registeredRoute: Routes.integrators.base }))
  })

  it('integrators signup passes both routes to Google button', () => {
    renderWithOutlet(<IntegratorsSignup />, '/signup')
    expect(googleProps).toHaveBeenCalledWith(
      expect.objectContaining({
        successRoute: Routes.integrators.base,
        registeredRoute: Routes.integrators.base,
      })
    )
  })

  it('invite signup passes invite URL to both Google routes', () => {
    const router = createTestMemoryRouter(
      [
        {
          path: '/',
          element: <Outlet context={outletContext} />,
          children: [{ path: '*', element: <SignUp invite={{ address: '0xabc', code: 'c', email: 'a@b.c' }} /> }],
        },
      ],
      { initialEntries: ['/account/invite?address=0xabc&code=c&email=a@b.c'] }
    )
    render(<TestRouterProvider router={router} />)
    expect(googleProps).toHaveBeenCalledWith(
      expect.objectContaining({
        successRoute: '/account/invite?address=0xabc&code=c&email=a@b.c',
        registeredRoute: '/account/invite?address=0xabc&code=c&email=a@b.c',
      })
    )
  })
})
