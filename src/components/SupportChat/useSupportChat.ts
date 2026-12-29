import { useState } from 'react'
import { useProfile } from '~src/queries/account'
import { SupportTicket, useSendSupportTicket } from '~src/queries/support'

/** `name` is the question for a name the profile does not have. */
export type ChatPhase = 'writing' | 'name' | 'sending' | 'sent' | 'error'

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

/** A support conversation: one message, filed as exactly one ticket. */
export const useSupportChat = () => {
  const { data: profile, isLoading: profileLoading } = useProfile()
  const { mutateAsync: sendTicket } = useSendSupportTicket()

  const [phase, setPhase] = useState<ChatPhase>('writing')
  const [draft, setDraft] = useState('')
  // The message shown in the conversation: held while the name is asked for, or already sent.
  const [message, setMessage] = useState('')
  const [providedName, setProvidedName] = useState('')

  const profileName = [profile?.firstName, profile?.lastName].filter(Boolean).join(' ')

  const submit = async (text: string, sender: string) => {
    setPhase('sending')
    try {
      await sendTicket(buildTicket(text, sender))
      setMessage(text)
      setDraft('')
      setPhase('sent')
    } catch {
      // Back in the field, so nothing typed is lost and sending again is the retry.
      setMessage('')
      setDraft(text)
      setPhase('error')
    }
  }

  // Waits for the profile, so a name it holds is never asked for.
  const canSend = !!draft.trim() && !profileLoading && phase !== 'sending' && phase !== 'sent'

  const send = () => {
    if (!canSend) return
    const text = draft.trim()
    // A held message means this draft answers the name question.
    if (message) {
      setProvidedName(text)
      return submit(message, text)
    }
    const sender = profileName || providedName
    if (sender) return submit(text, sender)
    setMessage(text)
    setDraft('')
    setPhase('name')
  }

  const startNewRequest = () => {
    setMessage('')
    setPhase('writing')
  }

  return {
    phase,
    draft,
    setDraft,
    message,
    canSend,
    send,
    startNewRequest,
    firstName: profile?.firstName,
    email: profile?.email,
  }
}

export type SupportConversation = ReturnType<typeof useSupportChat>
