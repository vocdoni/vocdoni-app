import remarkBreaks from 'remark-breaks'
import remarkGfm from 'remark-gfm'
import type { Options } from 'react-markdown'

// These texts were written in the Lexical editor, which breaks on every newline and has no setext headings,
// indented code or rules. The micromark constructs are switched off so the same text renders the same way.
function remarkEditorSyntax(this: { data: () => { micromarkExtensions?: unknown[] } }) {
  const data = this.data()
  data.micromarkExtensions = [
    ...(data.micromarkExtensions ?? []),
    { disable: { null: ['codeIndented', 'setextUnderline', 'thematicBreak'] } },
  ]
}

// Cast because the plugin's `this` is narrower than unified's Processor, and unified is not a direct dependency.
export const editorTextRemarkPlugins = [remarkGfm, remarkBreaks, remarkEditorSyntax] as NonNullable<
  Options['remarkPlugins']
>
