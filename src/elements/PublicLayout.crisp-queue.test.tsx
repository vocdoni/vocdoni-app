import { act, createTestI18n, render, TestMemoryRouter } from '~src/test-utils'
import PublicLayout from './PublicLayout'

const consent = vi.hoisted(() => ({ value: null as 'accepted' | null }))

vi.mock('~components/Auth/useAuth', () => ({
  useAuth: () => ({ isAuthenticated: false, logout: vi.fn() }),
}))
vi.mock('~components/Cookies/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~components/Cookies/utils')>()),
  getCookieConsent: () => consent.value,
}))
// The chat chunk itself is not under test: the queue must exist before it loads.
vi.mock('~components/Layout/CrispChat', () => ({ default: () => null }))

const renderLayout = async (props: { enableChat?: boolean; crispWebsiteId?: string }) => {
  const i18nInstance = await createTestI18n({
    useReactI18next: true,
    resources: { en: { common: { 'alt.images.org_logo': '{{org}} logo', vocdoni_logo: 'Vocdoni logo' } } },
  })

  await act(async () => {
    render(
      <TestMemoryRouter>
        <PublicLayout pathname='/en/processes/abc' enableChat={props.enableChat}>
          <div>content</div>
        </PublicLayout>
      </TestMemoryRouter>,
      { i18nInstance, appEnv: { CRISP_WEBSITE_ID: props.crispWebsiteId ?? '' } }
    )
  })
}

// CrispNicknameObserver queues the nickname on window.$crisp, so the queue must exist before the chat chunk loads.
describe('PublicLayout Crisp queue', () => {
  afterEach(() => {
    delete window.$crisp
    consent.value = null
  })

  it('creates the queue when chat is enabled, configured and accepted', async () => {
    consent.value = 'accepted'
    await renderLayout({ crispWebsiteId: 'site-1' })

    expect(window.$crisp).toEqual([])
  })

  it('does not create the queue when chat is disabled', async () => {
    consent.value = 'accepted'
    await renderLayout({ enableChat: false, crispWebsiteId: 'site-1' })

    expect(window.$crisp).toBeUndefined()
  })

  it('does not create the queue without consent', async () => {
    await renderLayout({ crispWebsiteId: 'site-1' })

    expect(window.$crisp).toBeUndefined()
  })
})
