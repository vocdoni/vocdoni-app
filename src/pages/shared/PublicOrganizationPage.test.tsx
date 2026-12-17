import type { ReactNode } from 'react'
import { renderToString } from 'react-dom/server'
import PublicOrganizationPage from './PublicOrganizationPage'

// The page as Vike renders it: the vike hooks and the providers that need a backend or a wallet are stubbed
// (as in PublicProcessPage.test.tsx).
const page = vi.hoisted(() => ({ data: undefined as unknown }))

vi.mock('vike-react/useData', () => ({ useData: () => page.data }))
vi.mock('vike-react/usePageContext', async () => {
  const { buildAppEnv } = await import('~src/app-env-build')
  const pageContext = { urlPathname: '/en/organization/0x1', globalContext: { appEnv: buildAppEnv({}) } }
  return { usePageContext: () => pageContext }
})
vi.mock('~src/pages/shared/publicPageRedirect', () => ({ usePreferredPublicLanguageRedirect: () => {} }))
vi.mock('~elements/organization/PublicPage', () => ({ default: () => <div>saas-organization</div> }))
vi.mock('~components/Organization/Archive/View', () => ({ default: () => <div>archive-view</div> }))
vi.mock('wagmi', () => ({ WagmiProvider: ({ children }: { children: ReactNode }) => <>{children}</> }))
vi.mock('~src/constants/wagmi', () => ({ wagmiConfig: {} }))
vi.mock('~components/Layout/ConnectionToast', () => ({
  ConnectionToastProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}))
vi.mock('~components/Auth/useAuth', () => ({ useAuth: () => ({ isAuthenticated: false, logout: () => {} }) }))
vi.mock('~components/Account/SaasAccountProvider', () => ({
  SaasAccountProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}))
vi.mock('~components/AnalyticsProvider', () => ({
  AnalyticsProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}))
vi.mock('~components/Cookies/CookieConsent', () => ({ CookieConsent: () => null }))

// The archive organisation must be in the markup the server sends on its first pass, not behind a lazy fallback.
describe('archive organization page', () => {
  it('server-renders the archive view without a suspended boundary', () => {
    page.data = {
      era: 'archive',
      legacyOrganization: {},
      legacyElectionsPage: {},
      meta: { language: 'en', alternates: [] },
    }
    const html = renderToString(<PublicOrganizationPage />)

    expect(html).toContain('archive-view')
    expect(html).not.toContain('<!--$!-->')
  })
})
