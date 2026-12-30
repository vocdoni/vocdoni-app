import { renderToString } from 'react-dom/server'
import { AllProviders, render, screen } from '~src/test-utils'
import { Markdown } from './Markdown'

describe('Markdown', () => {
  it('renders a GFM table with its header and cells', () => {
    const { container } = render(<Markdown>{'| Day | Hours |\n| --- | --- |\n| Mon | 9 |'}</Markdown>)

    expect(container.querySelector('table')).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Hours' })).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'Mon' })).toBeInTheDocument()
  })

  it('server-renders a GFM table', () => {
    const html = renderToString(
      <AllProviders>
        <Markdown>{'| Day | Hours |\n| --- | --- |\n| Mon | 9 |'}</Markdown>
      </AllProviders>
    )

    expect(html).toContain('<table')
    expect(html).toContain('Mon')
  })

  it('keeps tel and sms links, whatever the case of the scheme', () => {
    render(<Markdown>{'[Call](tel:+34600000000) [Text](sms:+34600000000) [Shout](TEL:+34600000000)'}</Markdown>)

    expect(screen.getByRole('link', { name: 'Call' })).toHaveAttribute('href', 'tel:+34600000000')
    expect(screen.getByRole('link', { name: 'Text' })).toHaveAttribute('href', 'sms:+34600000000')
    expect(screen.getByRole('link', { name: 'Shout' })).toHaveAttribute('href', 'TEL:+34600000000')
  })

  it('drops the link of a javascript URL and keeps its text', () => {
    render(<Markdown>{'[Click](javascript:alert(1))'}</Markdown>)

    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByText('Click')).toBeInTheDocument()
  })

  it('lets a caller urlTransform replace the default one', () => {
    render(<Markdown urlTransform={() => 'https://replaced.test'}>{'[Go](javascript:alert(1))'}</Markdown>)

    expect(screen.getByRole('link', { name: 'Go' })).toHaveAttribute('href', 'https://replaced.test')
  })

  it('renders a quote as a blockquote', () => {
    const { container } = render(<Markdown>{'> Quoted text'}</Markdown>)

    const quote = container.querySelector('blockquote')
    expect(quote).toHaveTextContent('Quoted text')
    // The editor's quote indent (jsdom keeps padding, but drops the border shorthand of a token).
    expect(quote).toHaveStyle({ paddingLeft: 'var(--chakra-spacing-4)' })
  })
})
