import { act, createTestI18n, render, screen, TestMemoryRouter, waitFor } from '~src/test-utils'
import PublicLayout from './PublicLayout'

vi.mock('~components/Auth/useAuth', () => ({
  useAuth: () => ({ isAuthenticated: false, logout: vi.fn() }),
}))

// The chat chunk fails to load, as it does after a deploy removed the old file or the network drops.
vi.mock('~components/Layout/CrispChat', () => {
  throw new Error('chunk load failed')
})

describe('PublicLayout when the chat chunk fails', () => {
  it('keeps the page content', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const i18nInstance = await createTestI18n({
      useReactI18next: true,
      resources: { en: { common: { 'alt.images.org_logo': '{{org}} logo', vocdoni_logo: 'Vocdoni logo' } } },
    })

    await act(async () => {
      render(
        <TestMemoryRouter>
          <PublicLayout pathname='/en/processes/abc'>
            <div>content</div>
          </PublicLayout>
        </TestMemoryRouter>,
        { i18nInstance }
      )
    })

    // The chat mounts after the first effect, so wait for the failed lazy import to be rendered.
    await waitFor(() => expect(consoleError).toHaveBeenCalled())
    expect(screen.getByText('content')).toBeInTheDocument()
    consoleError.mockRestore()
  })
})
