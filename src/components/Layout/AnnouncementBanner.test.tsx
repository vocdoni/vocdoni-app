import { renderToString } from 'react-dom/server'
import { AppEnvProvider } from '~src/app-env'
import { buildAppEnv } from '~src/app-env-build'
import { render, screen } from '~src/test-utils'
import AnnouncementBanner from './AnnouncementBanner'

const announcement = JSON.stringify({ status: 'info', message: { en: 'Heads up!' } })

const renderBanner = (rawAnnouncement: string) =>
  render(
    <AppEnvProvider value={buildAppEnv({ ANNOUNCEMENT: rawAnnouncement })}>
      <AnnouncementBanner />
    </AppEnvProvider>
  )

describe('AnnouncementBanner', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  // The banner reads its dismissed flag from localStorage, which throws when
  // rendered on the server. It sits on the app root, and the root is
  // server-rendered whenever HOME_PROCESS_ID turns it into a process page, so
  // the server pass must produce nothing instead of a 500.
  it('renders nothing (and does not throw) on the server', () => {
    expect(
      renderToString(
        <AppEnvProvider value={buildAppEnv({ ANNOUNCEMENT: announcement })}>
          <AnnouncementBanner />
        </AppEnvProvider>
      )
    ).toBe('')
  })

  it('renders Markdown formatting and links safely', () => {
    const markdownAnnouncement = JSON.stringify({
      status: 'info',
      message: 'Scheduled **maintenance** — see [status page](https://status.vocdoni.io).',
      lsKey: 'test.markdown',
    })

    renderBanner(markdownAnnouncement)

    const bold = screen.getByText('maintenance')
    expect(bold.tagName).toBe('STRONG')

    const link = screen.getByRole('link', { name: 'status page' })
    expect(link).toHaveAttribute('href', 'https://status.vocdoni.io')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noreferrer')
  })

  it('does not inject raw HTML tags or scripts into the DOM', () => {
    const xssAnnouncement = JSON.stringify({
      status: 'warning',
      message: 'Notice <script>window.__xss=1</script><img src=x onerror=alert(1)>',
      lsKey: 'test.xss',
    })

    const { container } = renderBanner(xssAnnouncement)

    const description = container.querySelector('.chakra-alert__description')
    expect(description).not.toBeNull()
    expect(description?.querySelector('script')).toBeNull()
    expect(description?.querySelector('img')).toBeNull()
    expect(description?.textContent).toContain('<script>window.__xss=1</script>')
    expect(description?.textContent).toContain('<img src=x onerror=alert(1)>')
  })

  it('sanitizes javascript: URLs in Markdown links', () => {
    const jsLinkAnnouncement = JSON.stringify({
      status: 'warning',
      message: '[Click here](javascript:alert(1))',
      lsKey: 'test.js-url',
    })

    const { container } = renderBanner(jsLinkAnnouncement)

    const description = container.querySelector('.chakra-alert__description')
    expect(description).not.toBeNull()
    const anchor = description?.querySelector('a')
    expect(anchor?.getAttribute('href') ?? '').not.toMatch(/^javascript:/i)
  })
})
