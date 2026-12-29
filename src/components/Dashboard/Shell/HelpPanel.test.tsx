import { useRef } from 'react'
import { act, fireEvent, render, screen } from '~src/test-utils'
import { getAuthMock, resetAuthMock, setAuthMock } from '~src/test-utils-react-providers-mock'
import { HelpPanel } from './HelpPanel'
import { useHelpConversation } from './useHelpConversation'

const bearedFetchMock = vi.fn()
let profileMock: Record<string, unknown> | null = null
let profileLoading = false

vi.mock('~components/Auth/useAuth', () => ({
  useAuth: () => getAuthMock(),
}))

vi.mock('~src/queries/account', () => ({
  useProfile: () => ({ data: profileMock, isLoading: profileLoading }),
}))

vi.mock('@calcom/embed-react', () => ({
  default: () => <div>CalEmbed</div>,
  getCalApi: vi.fn(async () => vi.fn()),
}))

const Harness = () => {
  const conversation = useHelpConversation()
  const focusRef = useRef<HTMLElement>(null)
  return <HelpPanel conversation={conversation} focusRef={focusRef} onClose={vi.fn()} />
}

const field = (name = 'Your message') => screen.getByRole('textbox', { name })
const sendButton = () => screen.getByRole('button', { name: 'Send' })

const sendMessage = async (text: string, name?: string) => {
  fireEvent.change(field(name), { target: { value: text } })
  await act(async () => {
    fireEvent.click(sendButton())
  })
}

const lastTicket = () => bearedFetchMock.mock.calls[bearedFetchMock.mock.calls.length - 1][1].body

describe('HelpPanel', () => {
  beforeEach(() => {
    bearedFetchMock.mockReset().mockResolvedValue(undefined)
    resetAuthMock()
    sessionStorage.clear()
    profileLoading = false
    profileMock = { firstName: 'Jane', lastName: 'Doe', email: 'jane@example.com' }
    setAuthMock({ currentAddress: '0x123', bearedFetch: bearedFetchMock })
  })

  it('greets by name and keeps "Send" off while there is nothing to send', () => {
    render(<Harness />)

    expect(screen.getByText(/^Hello, Jane\. Tell us what you need/)).toBeInTheDocument()
    expect(sendButton()).toBeDisabled()
    fireEvent.change(field(), { target: { value: '   ' } })
    expect(sendButton()).toBeDisabled()
  })

  it('offers a call booking and WhatsApp', () => {
    render(<Harness />, { appEnv: { CALCOM_EVENT_SLUG: 'team/vocdoni/30min' } })

    expect(screen.getByText('Prefer to talk?')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Book a call' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'WhatsApp' })).toHaveAttribute(
      'href',
      expect.stringMatching(/^https:\/\/wa\.me\/\d+$/)
    )
  })

  it('hides the call button when booking is not configured', () => {
    render(<Harness />)

    expect(screen.queryByRole('button', { name: 'Book a call' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'WhatsApp' })).toBeInTheDocument()
  })

  it('files exactly one ticket and shows the confirmation', async () => {
    render(<Harness />)
    await sendMessage('My census upload fails')

    expect(bearedFetchMock).toHaveBeenCalledTimes(1)
    expect(bearedFetchMock).toHaveBeenCalledWith('organizations/0x123/ticket', {
      method: 'POST',
      body: {
        title: '[Chat] My census upload fails',
        type: 'other',
        description: 'My census upload fails\n\n— Jane Doe',
      },
    })
    expect(screen.getByRole('status')).toHaveTextContent(
      'Thanks. We have your message and will reply to jane@example.com.'
    )
    expect(screen.getByText('My census upload fails')).toBeInTheDocument()
    expect(screen.getByText('Message sent')).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Send another' })).toHaveFocus()
  })

  it('files one ticket however often it is sent while the first is on its way', async () => {
    bearedFetchMock.mockReturnValue(new Promise(() => {}))
    render(<Harness />)
    await sendMessage('Once')
    fireEvent.keyDown(field(), { key: 'Enter', ctrlKey: true })

    expect(bearedFetchMock).toHaveBeenCalledTimes(1)
  })

  it('does not send on plain Enter, only with Cmd or Ctrl', async () => {
    render(<Harness />)
    fireEvent.change(field(), { target: { value: 'Line one' } })
    fireEvent.keyDown(field(), { key: 'Enter' })
    expect(bearedFetchMock).not.toHaveBeenCalled()

    await act(async () => {
      fireEvent.keyDown(field(), { key: 'Enter', ctrlKey: true })
    })
    expect(bearedFetchMock).toHaveBeenCalledTimes(1)
  })

  it('starts another, independent ticket with "Send another"', async () => {
    render(<Harness />)
    await sendMessage('First request')
    fireEvent.click(screen.getByRole('button', { name: 'Send another' }))

    expect(field()).toHaveFocus()
    expect(screen.queryByText('First request')).not.toBeInTheDocument()
    await sendMessage('Second request')
    expect(bearedFetchMock).toHaveBeenCalledTimes(2)
    expect(lastTicket().title).toBe('[Chat] Second request')
  })

  it('keeps the typed message on an error and sends the same ticket on retry', async () => {
    bearedFetchMock.mockRejectedValueOnce(new Error('boom'))
    render(<Harness />)
    await sendMessage('Something broke')

    expect(screen.getByRole('alert')).toHaveTextContent("we couldn't send your message")
    expect(field()).toHaveValue('Something broke')

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    })
    expect(bearedFetchMock).toHaveBeenCalledTimes(2)
    expect(lastTicket()).toEqual(bearedFetchMock.mock.calls[0][1].body)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('falls back to a confirmation without an address when the profile has none', async () => {
    profileMock = { firstName: 'Jane', lastName: 'Doe' }
    render(<Harness />)
    await sendMessage('No email on file')

    expect(screen.getByRole('status')).toHaveTextContent('We have your message and will reply by email.')
  })

  it('truncates a long first line into the ticket title', async () => {
    const longLine = 'a'.repeat(100)
    render(<Harness />)
    await sendMessage(`${longLine}\nsecond line`)

    expect(lastTicket().title).toBe(`[Chat] ${'a'.repeat(79)}…`)
    expect(lastTicket().description).toBe(`${longLine}\nsecond line\n\n— Jane Doe`)
  })

  it('asks for a name when the profile has none, then sends the held message', async () => {
    profileMock = { email: 'anon@example.com' }
    render(<Harness />)
    expect(screen.getByText(/^Hello\. Tell us/)).toBeInTheDocument()

    await sendMessage('I need help with a vote')
    expect(bearedFetchMock).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent("what's your name?")
    expect(field('Your name')).toHaveFocus()

    await sendMessage('Ada', 'Your name')
    expect(bearedFetchMock).toHaveBeenCalledTimes(1)
    expect(lastTicket().title).toBe('[Chat] I need help with a vote')
    expect(lastTicket().description).toBe('I need help with a vote\n\n— Ada')
  })

  it('keeps the held message when sending it under the given name fails', async () => {
    profileMock = { email: 'anon@example.com' }
    bearedFetchMock.mockRejectedValueOnce(new Error('boom'))
    render(<Harness />)
    await sendMessage('I need help with a vote')
    await sendMessage('Ada', 'Your name')

    expect(field()).toHaveValue('I need help with a vote')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    })
    expect(lastTicket().description).toBe('I need help with a vote\n\n— Ada')
  })

  describe('across organizations', () => {
    const switchTo = (address: string, rerender: (ui: React.ReactElement) => void) => {
      setAuthMock({ currentAddress: address, bearedFetch: bearedFetchMock })
      rerender(<Harness />)
    }

    it('starts clean in another organization, and keeps the first one’s conversation out of it', async () => {
      const { rerender } = render(<Harness />)
      await sendMessage('About the first')
      switchTo('0x456', rerender)

      expect(screen.queryByText('About the first')).not.toBeInTheDocument()
      expect(screen.queryByText('Message sent')).not.toBeInTheDocument()
      expect(field()).toHaveValue('')
    })

    it('keeps an unsent message for its own organization, and sends it nowhere else', async () => {
      const { rerender, unmount } = render(<Harness />)
      fireEvent.change(field(), { target: { value: 'For the first' } })
      switchTo('0x456', rerender)
      expect(field()).toHaveValue('')
      await sendMessage('For the second')
      expect(bearedFetchMock.mock.calls.map(([url]) => url)).toEqual(['organizations/0x456/ticket'])

      switchTo('0x123', rerender)
      expect(field()).toHaveValue('For the first')

      // A language switch remounts the frame
      unmount()
      render(<Harness />)
      expect(field()).toHaveValue('For the first')
    })

    it.each([
      ['arrives', (settle: { resolve: () => void }) => settle.resolve(), ''],
      ['fails', (settle: { reject: (e: Error) => void }) => settle.reject(new Error('boom')), 'On its way'],
    ])('leaves the other organization alone when a ticket on its way %s', async (_, end, kept) => {
      let settle!: { resolve: () => void; reject: (e: Error) => void }
      bearedFetchMock.mockReturnValueOnce(new Promise<void>((resolve, reject) => (settle = { resolve, reject })))
      const { rerender } = render(<Harness />)
      await sendMessage('On its way')
      switchTo('0x456', rerender)
      fireEvent.change(field(), { target: { value: 'Being written' } })
      await act(async () => end(settle))

      expect(field()).toHaveValue('Being written')
      expect(screen.queryByText('Message sent')).not.toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(JSON.parse(sessionStorage.getItem('help.draft.0x123') ?? '""')).toBe(kept)
    })
  })

  it('waits for the profile, so a name it holds is never asked for', () => {
    profileMock = null
    profileLoading = true
    render(<Harness />)
    fireEvent.change(field(), { target: { value: 'Early' } })

    expect(sendButton()).toBeDisabled()
  })
})
