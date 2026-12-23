import { Box, chakra, TextareaProps, useRecipe } from '@chakra-ui/react'
import { CodeHighlightNode, CodeNode } from '@lexical/code'
import { AutoLinkNode, LinkNode } from '@lexical/link'
import { ListItemNode, ListNode } from '@lexical/list'
import { $convertFromMarkdownString, TRANSFORMERS as DEFAULT_TRANSFORMERS } from '@lexical/markdown'
import { OverflowNode } from '@lexical/overflow'
import { CharacterLimitPlugin } from '@lexical/react/LexicalCharacterLimitPlugin'
import { LexicalComposer } from '@lexical/react/LexicalComposer'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary'
import { HistoryPlugin } from '@lexical/react/LexicalHistoryPlugin'
import { LinkPlugin } from '@lexical/react/LexicalLinkPlugin'
import { ListPlugin } from '@lexical/react/LexicalListPlugin'
import { MarkdownShortcutPlugin } from '@lexical/react/LexicalMarkdownShortcutPlugin'
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin'
import { HeadingNode, QuoteNode } from '@lexical/rich-text'
import { TableCellNode, TableNode, TableRowNode } from '@lexical/table'
import { $getRoot } from 'lexical'
import { FocusEvent, useState } from 'react'

import editor, { inheritedParagraph } from '~theme/editor'
import { FloatingLinkEditorPlugin, FloatingTextFormatToolbarPlugin } from './plugins'
import MarkdownValuePlugin from './plugins/MarkdownValuePlugin'
import OnChangeMarkdown from './plugins/OnChangeMarkdown'
import PlaceholderPlugin from './plugins/PlaceholderPlugin'
import ReadOnlyPlugin from './plugins/ReadOnlyPlugin'

type EditorProps = {
  disabled?: boolean
  maxLength?: number
  onChange?: (value: string) => void
  placeholder?: string
  /** Accessible name of the textbox; falls back to the placeholder. */
  ariaLabel?: string
  defaultValue?: string
  value?: string
  variant?: TextareaProps['variant']
  /** `text`: as tall as its lines and in the type of its place, for a text typed where it is read. */
  size?: 'text'
  padding?: TextareaProps['padding']
}

const TRANSFORMERS = DEFAULT_TRANSFORMERS

const ChakraContentEditable = chakra(ContentEditable)

const theme = {
  text: {
    bold: 'lexical-bold',
    italic: 'lexical-italic',
    underline: 'lexical-underline',
    strikethrough: 'lexical-strikethrough',
  },
  list: {
    ul: 'lexical-ul',
    ol: 'lexical-ol',
    listitem: 'lexical-li',
  },
  link: 'lexical-link',
  quote: 'lexical-quote',
  heading: {
    h1: 'lexical-h1',
    h2: 'lexical-h2',
    h3: 'lexical-h3',
    h4: 'lexical-h4',
    h5: 'lexical-h5',
  },
  paragraph: 'lexical-paragraph',
}

const MarkdownEditor = (props: EditorProps) => {
  const [floatingAnchorElem, setFloatingAnchorElem] = useState<HTMLDivElement | null>(null)
  const [isLinkEditMode, setIsLinkEditMode] = useState(false)
  // The floating toolbars watch every selection change in the document, so they only run in the editor in use.
  // Moving into their popups (rendered inside this box) keeps them; so does a blur to nowhere (a click on a
  // popup's background, or on a link where Safari focuses nothing).
  const [hasFocus, setHasFocus] = useState(false)
  const onBlur = (event: FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget
    if (next && !event.currentTarget.contains(next)) setHasFocus(false)
  }
  const isText = props.size === 'text'
  const isUnstyled = props.variant === ('unstyled' as EditorProps['variant'])
  const recipe = useRecipe({ key: 'textarea' })
  const textareaStyles = isUnstyled ? undefined : recipe(props)
  const onChange = props.onChange ?? (() => {})

  return (
    <>
      <Box position='relative' w='full' display='grid' onFocus={() => setHasFocus(true)} onBlur={onBlur}>
        <RichTextPlugin
          contentEditable={
            <Box ref={setFloatingAnchorElem} w='full' gridArea='1 / 1'>
              <ChakraContentEditable
                aria-multiline='true'
                aria-label={props.ariaLabel ?? props.placeholder}
                overflow='auto'
                role='textbox'
                minH={isText ? undefined : '[30px]'}
                w='full'
                h={isText ? 'auto' : 'full'}
                css={[textareaStyles, editor, isText && inheritedParagraph]}
              />
            </Box>
          }
          aria-placeholder={props.placeholder}
          placeholder={<></>}
          ErrorBoundary={LexicalErrorBoundary}
        />
        <PlaceholderPlugin placeholder={props.placeholder} textareaStyles={textareaStyles} />
        {/* Inside the box so focus events from their portaled popups reach its handlers */}
        {floatingAnchorElem && hasFocus && !props.disabled && (
          <>
            <FloatingLinkEditorPlugin
              anchorElem={floatingAnchorElem}
              isLinkEditMode={isLinkEditMode}
              setIsLinkEditMode={setIsLinkEditMode}
            />
            <FloatingTextFormatToolbarPlugin anchorElem={floatingAnchorElem} setIsLinkEditMode={setIsLinkEditMode} />
          </>
        )}
      </Box>

      <HistoryPlugin />
      <ListPlugin />
      <LinkPlugin />
      <ReadOnlyPlugin disabled={props.disabled} />
      <MarkdownValuePlugin value={props.value} transformers={TRANSFORMERS} />
      <OnChangeMarkdown onChange={onChange} transformers={TRANSFORMERS} />
      {props.maxLength && props.maxLength > 0 && <CharacterLimitPlugin maxLength={props.maxLength} charset='UTF-8' />}
      <MarkdownShortcutPlugin transformers={TRANSFORMERS} />
    </>
  )
}

const Editor = (props: EditorProps) => {
  const initialMarkdown = props.value ?? props.defaultValue ?? ''

  const settings = {
    namespace: '',
    theme,
    onError(error: any) {
      throw error
    },
    nodes: [
      HeadingNode,
      ListNode,
      ListItemNode,
      QuoteNode,
      CodeNode,
      CodeHighlightNode,
      TableNode,
      TableCellNode,
      TableRowNode,
      AutoLinkNode,
      LinkNode,
      OverflowNode,
    ],
    editorState(editor: any) {
      editor.update(() => {
        $convertFromMarkdownString(initialMarkdown, TRANSFORMERS)
        $getRoot().selectEnd()
      })
    },
  }

  return (
    <LexicalComposer initialConfig={settings}>
      <MarkdownEditor {...props} />
    </LexicalComposer>
  )
}

export default Editor
