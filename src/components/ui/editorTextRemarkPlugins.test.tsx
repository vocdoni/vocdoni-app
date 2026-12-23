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

  it('still renders headings, lists, emphasis, strikethrough and links', () => {
    const { container } = renderEditorText('# H\n\n- a\n- b\n\n**bold** ~~gone~~ [l](https://x.y)')

    expect(container.querySelector('h2')).toHaveTextContent('H')
    expect(container.querySelectorAll('ul > li')).toHaveLength(2)
    expect(container.querySelector('strong')).toHaveTextContent('bold')
    expect(container.querySelector('del')).toHaveTextContent('gone')
    expect(screen.getByRole('link', { name: 'l' })).toHaveAttribute('href', 'https://x.y')
  })
})
