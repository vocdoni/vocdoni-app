import userEvent from '@testing-library/user-event'
import { act, render, screen, waitFor } from '~src/test-utils'
import Editor from './index'

if (!Range.prototype.getBoundingClientRect) {
  Range.prototype.getBoundingClientRect = () =>
    ({
      x: 0,
      y: 0,
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      width: 0,
      height: 0,
      toJSON: () => '',
    }) as DOMRect
}

describe('Editor', () => {
  it('renders a contenteditable textbox with placeholder', () => {
    render(<Editor placeholder='Add a description...' defaultValue='' />)

    const textbox = screen.getByRole('textbox')
    expect(textbox).toHaveAttribute('contenteditable')
    const placeholder = screen.getByText('Add a description...')
    expect(placeholder).toBeInTheDocument()
    expect(placeholder).toHaveAttribute('aria-hidden', 'true')
  })

  it('can focus the editor without errors', async () => {
    const user = userEvent.setup()

    render(<Editor placeholder='Add a description...' defaultValue='' />)

    const textbox = screen.getByRole('textbox')
    await user.click(textbox)
    expect(textbox).toHaveFocus()
  })

  it('renders and updates the editor with controlled markdown value', async () => {
    const { rerender } = render(<Editor value='Hello world' />)

    const textbox = screen.getByRole('textbox')
    await waitFor(() => expect(textbox).toHaveTextContent('Hello world'))

    rerender(<Editor value='Updated content' />)

    await waitFor(() => expect(textbox).toHaveTextContent('Updated content'))
  })

  it('names the textbox after its label, falling back to the placeholder', () => {
    const { unmount } = render(<Editor ariaLabel='Description' placeholder='Add a description...' />)
    expect(screen.getByRole('textbox', { name: 'Description' })).toBeInTheDocument()
    unmount()

    render(<Editor placeholder='Add a description...' />)
    expect(screen.getByRole('textbox', { name: 'Add a description...' })).toBeInTheDocument()
  })

  // Each floating toolbar listens to every selection change in the document: with one per editor, a form with
  // many editors ran all of them on each caret move
  it('runs the floating toolbars only for the focused editor', async () => {
    const user = userEvent.setup()
    const listening = new Set<EventListenerOrEventListenerObject>()
    const { addEventListener, removeEventListener } = document
    const add = vi.spyOn(document, 'addEventListener').mockImplementation(function (this: Document, ...args) {
      if (args[0] === 'selectionchange') listening.add(args[1])
      return addEventListener.apply(this, args)
    })
    const remove = vi.spyOn(document, 'removeEventListener').mockImplementation(function (this: Document, ...args) {
      if (args[0] === 'selectionchange') listening.delete(args[1])
      return removeEventListener.apply(this, args)
    })

    try {
      render(
        <>
          <Editor placeholder='First' defaultValue='' />
          <Editor placeholder='Second' defaultValue='' />
          <Editor placeholder='Third' defaultValue='' />
          <input aria-label='Elsewhere' />
        </>
      )
      // Lexical itself listens once per document, whatever the number of editors
      const idle = listening.size

      const [first, second] = screen.getAllByRole('textbox')
      await user.click(first)
      expect(listening.size).toBe(idle + 1)

      await user.click(second)
      expect(listening.size).toBe(idle + 1)

      await user.click(screen.getByRole('textbox', { name: 'Elsewhere' }))
      expect(listening.size).toBe(idle)
    } finally {
      add.mockRestore()
      remove.mockRestore()
    }
  })

  it('shows the format toolbar for a selection in the focused editor', async () => {
    const user = userEvent.setup()
    render(<Editor placeholder='Add a description...' defaultValue='hello world' />)

    const textbox = screen.getByRole('textbox')
    await user.click(textbox)
    const text = textbox.querySelector('span')!.firstChild!
    const range = document.createRange()
    range.setStart(text, 0)
    range.setEnd(text, 5)
    window.getSelection()!.removeAllRanges()
    window.getSelection()!.addRange(range)
    document.dispatchEvent(new Event('selectionchange'))

    expect(await screen.findByRole('button', { name: 'Bold' })).toBeInTheDocument()
  })

  it('stops the floating toolbars when focus leaves through one of them', async () => {
    const user = userEvent.setup()
    const listening = new Set<EventListenerOrEventListenerObject>()
    const { addEventListener, removeEventListener } = document
    const add = vi.spyOn(document, 'addEventListener').mockImplementation(function (this: Document, ...args) {
      if (args[0] === 'selectionchange') listening.add(args[1])
      return addEventListener.apply(this, args)
    })
    const remove = vi.spyOn(document, 'removeEventListener').mockImplementation(function (this: Document, ...args) {
      if (args[0] === 'selectionchange') listening.delete(args[1])
      return removeEventListener.apply(this, args)
    })

    try {
      render(
        <>
          <Editor placeholder='Add a description...' defaultValue='hello world' />
          <input aria-label='Elsewhere' />
        </>
      )
      const idle = listening.size
      const textbox = screen.getAllByRole('textbox')[0]
      await user.click(textbox)
      const text = textbox.querySelector('span')!.firstChild!
      const range = document.createRange()
      range.setStart(text, 0)
      range.setEnd(text, 5)
      window.getSelection()!.removeAllRanges()
      window.getSelection()!.addRange(range)
      document.dispatchEvent(new Event('selectionchange'))

      // Focus moves into the toolbar, then on to another field
      await user.click(await screen.findByRole('button', { name: 'Bold' }))
      expect(listening.size).toBe(idle + 1)
      await user.click(screen.getByRole('textbox', { name: 'Elsewhere' }))

      expect(listening.size).toBe(idle)
    } finally {
      add.mockRestore()
      remove.mockRestore()
    }
  })

  const select = (node: Node, end: number) => {
    const range = document.createRange()
    range.setStart(node, 0)
    range.setEnd(node, end)
    window.getSelection()!.removeAllRanges()
    window.getSelection()!.addRange(range)
    document.dispatchEvent(new Event('selectionchange'))
  }

  const startLink = async (user: ReturnType<typeof userEvent.setup>) => {
    render(<Editor placeholder='Add a description...' defaultValue='hello world' />)
    const textbox = screen.getByRole('textbox')
    await user.click(textbox)
    select(textbox.querySelector('span')!.firstChild!, 5)
    await user.click(await screen.findByRole('button', { name: 'Link' }))
    return { textbox, input: await screen.findByPlaceholderText('Enter link URL') }
  }

  it('adds the https:// a typed link lacks, and refuses a dangerous one', async () => {
    const user = userEvent.setup()
    const { textbox, input } = await startLink(user)

    await user.clear(input)
    await user.type(input, 'javascript:alert(1){Enter}')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(textbox.querySelector('a')?.getAttribute('href')).not.toContain('javascript:')

    await user.clear(input)
    await user.type(input, 'www.example.org')
    expect(input).not.toHaveAttribute('aria-invalid', 'true')
    await user.click(screen.getByRole('button', { name: 'Confirm' }))

    await waitFor(() => expect(textbox.querySelector('a')).toHaveAttribute('href', 'https://www.example.org'))
  })

  it('leaves no link behind when a new one is cancelled', async () => {
    const user = userEvent.setup()
    const { textbox } = await startLink(user)

    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    await waitFor(() => expect(textbox.querySelector('a')).toBeNull())
    expect(textbox).toHaveTextContent('hello world')
  })

  it.each([
    ['https://www.example.org', 'https://www.example.org'],
    // Opening the corrected address would hide that the saved one is broken for voters
    ['www.example.org', undefined],
    ['/admin', undefined],
  ])('opens %s on Ctrl+click as %s', async (saved, opened) => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    try {
      render(<Editor defaultValue={`[Statutes](${saved})`} />)
      const textbox = screen.getByRole('textbox')
      await userEvent.setup().click(textbox)
      const link = await waitFor(() => {
        const anchor = textbox.querySelector('a')
        expect(anchor).not.toBeNull()
        return anchor!
      })
      await act(async () => select(link.querySelector('span')!.firstChild!, 1))
      await act(async () => {
        link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }))
      })

      if (opened) expect(open).toHaveBeenCalledWith(opened, '_blank', 'noopener,noreferrer')
      else expect(open).not.toHaveBeenCalled()
    } finally {
      open.mockRestore()
    }
  })
})
