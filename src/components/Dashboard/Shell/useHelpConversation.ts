import { useSessionStorage } from '@uidotdev/usehooks'
import { useState } from 'react'
import { useAuth } from '~components/Auth/useAuth'
import { SessionStorageKeys } from '~constants'
import { useProfile } from '~src/queries/account'
import { SupportTicket, useSendSupportTicket } from '~src/queries/support'

/** `name` is the question for a name the profile does not have. */
export type HelpPhase = 'writing' | 'name' | 'sending' | 'sent' | 'error'

const TITLE_MAX_LENGTH = 80
// Backend-facing triage metadata, not user-visible
const TICKET_TYPE = 'other'
const TITLE_PREFIX = '[Chat] '

const ticketTitle = (message: string) => {
  const firstLine = message.split('\n')[0].trim()
  const truncated = firstLine.length > TITLE_MAX_LENGTH ? `${firstLine.slice(0, TITLE_MAX_LENGTH - 1)}…` : firstLine
  return `${TITLE_PREFIX}${truncated}`
}

const buildTicket = (message: string, sender: string): SupportTicket => ({
  title: ticketTitle(message),
  type: TICKET_TYPE,
  description: sender ? `${message}\n\n— ${sender}` : message,
})

type Conversation = {
  phase: HelpPhase
  /** The message shown: held while the name is asked for, or already sent. */
  message: string
}

const NEW_CONVERSATION: Conversation = { phase: 'writing', message: '' }

/** The help conversation with the selected organization: one message, filed as exactly one ticket. */
export const useHelpConversation = () => {
  const { currentAddress = '' } = useAuth()
  const { data: profile, isLoading: profileLoading } = useProfile()
  const { mutateAsync: sendTicket } = useSendSupportTicket()

  // By organization: the frame outlives a switch, and nothing said in one may show, or land, in another.
  const [conversations, setConversations] = useState<Record<string, Conversation>>({})
  const { phase, message } = conversations[currentAddress] ?? NEW_CONVERSATION
  const show = (conversation: Conversation) => setConversations((all) => ({ ...all, [currentAddress]: conversation }))

  // In storage, so a language switch, which remounts the frame, does not lose it. Kept until the ticket is filed.
  const [draft, setDraft] = useSessionStorage(`${SessionStorageKeys.HelpDraft}.${currentAddress}`, '')
  const [name, setName] = useState('')

  const profileName = [profile?.firstName, profile?.lastName].filter(Boolean).join(' ')
  const answering = !!message && phase !== 'sent'
  const text = answering ? name : draft

  // Everything here is of the organization it was sent from, also when it ends after a switch to another.
  const submit = async (body: string, sender: string) => {
    show({ phase: 'sending', message })
    try {
      await sendTicket(buildTicket(body, sender))
      setDraft('')
      show({ phase: 'sent', message: body })
    } catch {
      // The draft is still in the field, so sending again is the retry.
      show({ phase: 'error', message: '' })
    }
  }

  // Waits for the profile, so a name it holds is never asked for.
  const canSend = !!text.trim() && !profileLoading && phase !== 'sending' && phase !== 'sent'

  const send = () => {
    if (!canSend) return
    const sender = profileName || name.trim()
    if (answering || sender) return submit(answering ? message : draft.trim(), sender)
    show({ phase: 'name', message: draft.trim() })
  }

  return {
    phase,
    /** What the field holds: the message, or the name once it is asked for. */
    draft: text,
    setDraft: answering ? setName : setDraft,
    message,
    canSend,
    send,
    startNewRequest: () => show(NEW_CONVERSATION),
    firstName: profile?.firstName,
    email: profile?.email,
  }
}

export type HelpConversation = ReturnType<typeof useHelpConversation>
