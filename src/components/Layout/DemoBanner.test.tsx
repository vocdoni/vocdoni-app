import { renderToString } from 'react-dom/server'
import { AllProviders, render, screen } from '~src/test-utils'
import DemoBanner from './DemoBanner'

const renderBanner = (environment: string | undefined, short = false) =>
  render(<DemoBanner short={short} />, { appEnv: { VOCDONI_ENVIRONMENT: environment } })

describe('DemoBanner', () => {
  it('warns on TRY that payments are not real and links to the real app', () => {
    renderBanner('try')

    expect(screen.getByText(/Demo environment for testing only/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'app.vocdoni.io' })).toHaveAttribute('href', 'https://app.vocdoni.io')
  })

  it('shows the short notice on voter pages', () => {
    renderBanner('try', true)

    expect(screen.getByText('Demo vote, for testing only.')).toBeInTheDocument()
    expect(screen.queryByText(/Demo environment for testing only/)).toBeNull()
  })

  it.each(['dev', 'stg', 'prod', undefined])('renders nothing on %s', (environment) => {
    renderBanner(environment)

    expect(screen.queryByText(/Demo environment/)).toBeNull()
    expect(screen.queryByRole('link', { name: 'app.vocdoni.io' })).toBeNull()
  })

  // Unlike the announcement, the notice must stay for as long as the page is a demo.
  it('cannot be dismissed', () => {
    renderBanner('try')

    expect(screen.queryByRole('button')).toBeNull()
  })

  // It reads no browser storage, so the server renders it and the voter never sees it pop in.
  it('renders on the server', () => {
    const html = renderToString(
      <AllProviders appEnv={{ VOCDONI_ENVIRONMENT: 'try' }}>
        <DemoBanner short />
      </AllProviders>
    )

    expect(html).toContain('Demo vote, for testing only.')
  })
})
