import { render, screen, within } from '~src/test-utils'
import { VoterCredit, VoterShell } from './VoterShell'

const credit = { text: 'Votació feta amb', brand: 'Vocdoni' }

describe('VoterShell', () => {
  it('shows the organisation with the Vocdoni symbol, the actions, the column and the credit', () => {
    render(
      <VoterShell name='Ateneu de Vallnova' actions={<button>CA</button>} credit={credit}>
        <h1>Assemblea General Ordinària 2026</h1>
      </VoterShell>
    )

    const banner = screen.getByRole('banner')
    expect(within(banner).getByText('Ateneu de Vallnova')).toBeInTheDocument()
    expect(banner.querySelector('svg[aria-hidden]')).not.toBeNull()
    expect(within(banner).getByRole('button', { name: 'CA' })).toBeInTheDocument()
    expect(within(screen.getByRole('main')).getByRole('heading', { name: /Assemblea/ })).toBeInTheDocument()
    expect(within(screen.getByRole('contentinfo')).getByRole('img', { name: 'Vocdoni' })).toBeInTheDocument()
    expect(screen.getByText('Votació feta amb')).toBeInTheDocument()
  })

  // The root holds the full-height floor: a banner outside it would make every voter page scroll by its height.
  it('puts the banner inside the frame, before the top bar', () => {
    render(
      <VoterShell name='Ateneu' banner={<div role='alert'>Demo</div>} credit={credit}>
        <p>content</p>
      </VoterShell>
    )

    const root = document.querySelector('[data-scope="voter-shell"][data-part="root"]')
    expect(root?.firstElementChild).toBe(screen.getByRole('alert'))
  })

  it('carries the credit links in its foot', () => {
    render(
      <VoterShell name='Ateneu' credit={{ ...credit, links: <a href='/privacy'>Política de privacitat</a> }}>
        <p>content</p>
      </VoterShell>
    )

    const foot = screen.getByRole('contentinfo')
    expect(within(foot).getByRole('link', { name: 'Política de privacitat' })).toBeInTheDocument()
  })

  it('shows the organisation logo instead of the symbol when given', () => {
    render(
      <VoterShell name='Ateneu de Vallnova' logo={<img alt='Ateneu de Vallnova' src='logo.png' />} credit={credit}>
        <p>content</p>
      </VoterShell>
    )

    const banner = screen.getByRole('banner')
    expect(within(banner).getByRole('img', { name: 'Ateneu de Vallnova' })).toBeInTheDocument()
    expect(banner.querySelector('svg')).toBeNull()
  })

  it('has no strip and no rail on a screen without the agenda', () => {
    render(
      <VoterShell name='Ateneu' credit={credit}>
        <p>content</p>
      </VoterShell>
    )

    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
    expect(document.querySelector('[data-part="strip"]')).toBeNull()
  })

  it('puts the vote head in the strip with the progress, and in the named rail over the agenda', () => {
    render(
      <VoterShell
        name='Ateneu'
        head={{ title: 'Assemblea General Ordinària 2026', status: <span>Oberta fins dijous</span> }}
        progress={<div>Pregunta 1 de 4</div>}
        rail={<ol aria-label='steps' />}
        railLabel='Preguntes a votar'
        column='full'
        credit={credit}
      >
        <p>content</p>
      </VoterShell>
    )

    const strip = document.querySelector('[data-part="strip"]') as HTMLElement
    expect(within(strip).getByText('Assemblea General Ordinària 2026')).toBeInTheDocument()
    expect(within(strip).getByText('Pregunta 1 de 4')).toBeInTheDocument()
    const rail = screen.getByRole('complementary', { name: 'Preguntes a votar' })
    expect(within(rail).getByText('Assemblea General Ordinària 2026')).toBeInTheDocument()
    expect(within(rail).getByText('Oberta fins dijous')).toBeInTheDocument()
    expect(within(rail).getByRole('list', { name: 'steps' })).toBeInTheDocument()
  })

  it('with a head and no rail, puts the head in the strip and over the column, and draws no rail', () => {
    render(
      <VoterShell name='Ateneu' head={{ title: 'Assemblea General Ordinària 2026' }} column='full' credit={credit}>
        <p>content</p>
      </VoterShell>
    )

    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
    const strip = document.querySelector('[data-part="strip"]') as HTMLElement
    expect(within(strip).getByText('Assemblea General Ordinària 2026')).toBeInTheDocument()
    const columnHead = within(screen.getByRole('main')).getByText('Assemblea General Ordinària 2026')
    expect(columnHead.closest('[data-part="column-head"]')).not.toBeNull()
  })

  it('marks its column and foot so an action bar can take the credit', () => {
    render(
      <VoterShell name='Ateneu' credit={credit}>
        <p>content</p>
      </VoterShell>
    )

    expect(screen.getByRole('main')).toHaveAttribute('data-part', 'main')
    expect(screen.getByRole('contentinfo')).toHaveAttribute('data-part', 'foot')
  })
})

describe('VoterCredit', () => {
  it('reads the words and the wordmark by its name', () => {
    render(<VoterCredit {...credit} />)

    expect(screen.getByText('Votació feta amb')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Vocdoni' })).toBeInTheDocument()
  })

  it('puts the links after the wordmark, on the same line (owner ruling R18)', () => {
    render(<VoterCredit {...credit} links={<a href='/terms'>Termes d'ús</a>} />)

    const line = screen.getByText('Votació feta amb').parentElement as HTMLElement
    const link = within(line).getByRole('link', { name: "Termes d'ús" })
    const wordmark = within(line).getByRole('img', { name: 'Vocdoni' })
    expect(wordmark.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('renders the same inside the shell, where it takes the styles the shell resolved, as on its own', () => {
    const alone = render(<VoterCredit {...credit} />)
    const aloneClass = screen.getByText('Votació feta amb').parentElement?.className
    alone.unmount()
    render(
      <VoterShell name='Ateneu' credit={credit}>
        <VoterCredit {...credit} />
      </VoterShell>
    )

    const inShell = within(screen.getByRole('main')).getByText('Votació feta amb').parentElement
    const inFoot = within(screen.getByRole('contentinfo')).getByText('Votació feta amb').parentElement
    expect(inShell?.className).toBe(aloneClass)
    expect(inFoot?.className).toBe(aloneClass)
  })
})
