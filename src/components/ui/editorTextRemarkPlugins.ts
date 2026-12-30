import remarkBreaks from 'remark-breaks'
import remarkGfm from 'remark-gfm'
import type { Options } from 'react-markdown'

// These texts were written in the Lexical editor, which breaks on every newline and has no setext headings, indented
// code, rules or link definitions. The micromark constructs are switched off so the same text renders the same way.
function remarkEditorSyntax(this: { data: () => { micromarkExtensions?: unknown[] } }) {
  const data = this.data()
  data.micromarkExtensions = [
    ...(data.micromarkExtensions ?? []),
    { disable: { null: ['codeIndented', 'setextUnderline', 'thematicBreak', 'definition'] } },
  ]
}

type HighlightNode = { type: string; value?: string; data?: { hName: string }; children?: HighlightNode[] }

// The editor's highlight, `==text==`, which the Lexical HIGHLIGHT transformer rendered as a mark.
const HIGHLIGHT = /==([^\s=](?:[^=]*[^\s=])?)==/g

const splitHighlights = (value: string): HighlightNode[] => {
  const nodes: HighlightNode[] = []
  let last = 0
  for (const match of value.matchAll(HIGHLIGHT)) {
    if (match.index > last) nodes.push({ type: 'text', value: value.slice(last, match.index) })
    nodes.push({ type: 'emphasis', data: { hName: 'mark' }, children: [{ type: 'text', value: match[1] }] })
    last = match.index + match[0].length
  }
  if (last === 0) return [{ type: 'text', value }]
  if (last < value.length) nodes.push({ type: 'text', value: value.slice(last) })
  return nodes
}

// Only text nodes are split, so inline code keeps its `==`.
const visitHighlights = (node: HighlightNode) => {
  node.children = node.children?.flatMap((child) => {
    if (child.type === 'text' && child.value !== undefined) return splitHighlights(child.value)
    visitHighlights(child)
    return [child]
  })
}

function remarkEditorHighlight() {
  return (tree: HighlightNode) => visitHighlights(tree)
}

// Cast because the plugin's `this` is narrower than unified's Processor, and unified is not a direct dependency.
export const editorTextRemarkPlugins = [
  // The editor struck through only double tildes, so `10~12h` stays as written.
  [remarkGfm, { singleTilde: false }],
  remarkBreaks,
  remarkEditorSyntax,
  remarkEditorHighlight,
] as NonNullable<Options['remarkPlugins']>
