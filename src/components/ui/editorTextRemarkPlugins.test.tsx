import { render, screen } from '~src/test-utils'
import { Markdown } from './Markdown'
import { editorTextRemarkPlugins } from './editorTextRemarkPlugins'

const renderEditorText = (text: string) => render(<Markdown remarkPlugins={editorTextRemarkPlugins}>{text}</Markdown>)

describe('editorTextRemarkPlugins', () => {
  it('keeps every newline the editor wrote as a line break', () => {
    const { container } = renderEditorText('Agenda:\nPoint one\nPoint two')

    const paragraph = container.querySelector('p')
    expect(paragraph).toHaveTextContent('Agenda: Point one Point two')
    expect(paragraph?.querySelectorAll('br')).toHaveLength(2)
  })

  it('does not turn a line above dashes or equals signs into a heading or a rule', () => {
    const { container } = renderEditorText('Title\n---\nbody')
    expect(container.querySelector('h1, h2, hr')).toBeNull()
    expect(screen.getByText(/---/)).toBeInTheDocument()

    const { container: setext } = renderEditorText('Title\n===')
    expect(setext.querySelector('h1, h2')).toBeNull()
  })

  it('does not render indented text as code', () => {
    const { container } = renderEditorText('para\n\n    indented')
    expect(container.querySelector('pre, code')).toBeNull()
  })

  it('keeps a line that looks like a link definition in the paragraph', () => {
    const { container } = renderEditorText('intro\n\n[Nota]: importante\n\nfin')

    const paragraphs = Array.from(container.querySelectorAll('p')).map((paragraph) => paragraph.textContent)
    expect(paragraphs).toEqual(['intro', '[Nota]: importante', 'fin'])
  })

  it('does not strike through a single tilde', () => {
    const { container } = renderEditorText('10~12h and 16~18h, ~~gone~~')

    expect(container.querySelector('del')).toHaveTextContent('gone')
    expect(container.querySelectorAll('del')).toHaveLength(1)
    expect(container.querySelector('p')).toHaveTextContent('10~12h and 16~18h')
  })

  it('renders the editor highlight as a mark', () => {
    const { container } = renderEditorText('a ==high== b')

    expect(container.querySelector('mark')).toHaveTextContent('high')
    expect(container.querySelector('p')).toHaveTextContent('a high b')
  })

  it('leaves a divider of equals signs as text', () => {
    const { container } = renderEditorText('above\n\n==========\n\nbelow')

    expect(container.querySelector('mark')).toBeNull()
    expect(screen.getByText('==========')).toBeInTheDocument()
  })

  it('leaves a lone equals sign and highlight markers in inline code unchanged', () => {
    const { container } = renderEditorText('a == b and `==code==`')

    expect(container.querySelector('mark')).toBeNull()
    expect(container.querySelector('p')).toHaveTextContent('a == b and ==code==')
    expect(container.querySelector('code')).toHaveTextContent('==code==')
  })

  it('still renders headings, lists, emphasis, strikethrough and links', () => {
    const { container } = renderEditorText('# H\n\n- a\n- b\n\n**bold** ~~gone~~ [l](https://x.y)')

    expect(container.querySelector('h2')).toHaveTextContent('H')
    expect(container.querySelectorAll('ul > li')).toHaveLength(2)
    expect(container.querySelector('strong')).toHaveTextContent('bold')
    expect(container.querySelector('del')).toHaveTextContent('gone')
    expect(screen.getByRole('link', { name: 'l' })).toHaveAttribute('href', 'https://x.y')
  })
})
