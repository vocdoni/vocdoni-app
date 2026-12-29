import { Box, Button, chakra, Icon, Text, Textarea, useSlotRecipe } from '@chakra-ui/react'
import { type KeyboardEvent, type Ref, type RefObject, useCallback, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { BookerModalButton } from '~components/Dashboard/Booker'
import { CloseButton } from '~components/ui/CloseButton'
import { useAppEnv } from '~src/app-env'
import { CloseIcon } from '~theme/icons'
import type { HelpConversation } from './useHelpConversation'

type HelpPanelProps = {
  conversation: HelpConversation
  onClose: () => void
  /** The field, or "Send another" once sent: what opening the panel focuses. */
  focusRef: RefObject<HTMLElement | null>
}

/** The help panel's content: its head, the conversation and the foot that writes or starts again. */
export const HelpPanel = ({ conversation, onClose, focusRef }: HelpPanelProps) => {
  const { t } = useTranslation()
  const styles = useSlotRecipe({ key: 'messagePanel' })()
  const { phase, message } = conversation
  const bodyRef = useRef<HTMLDivElement>(null)
  const shownPhase = useRef(phase)
  const setFocus = useCallback(
    (element: HTMLElement | null) => {
      focusRef.current = element
    },
    [focusRef]
  )

  // Follows the conversation as it moves on; opening is the container's to focus.
  useEffect(() => {
    if (shownPhase.current === phase) return
    shownPhase.current = phase
    if (phase === 'sending') return
    focusRef.current?.focus()
    if (bodyRef.current) bodyRef.current.scrollTop = bodyRef.current.scrollHeight
  }, [phase, focusRef])

  return (
    <chakra.div css={styles.root}>
      <chakra.div css={styles.head}>
        <chakra.div css={styles.heading}>
          <chakra.span css={styles.title}>{t('help.title', { defaultValue: 'Vocdoni help' })}</chakra.span>
          <chakra.span css={styles.subtitle}>{t('help.subtitle', { defaultValue: 'We reply by email' })}</chakra.span>
        </chakra.div>
        <CloseButton variant='dismiss' size='mini' title={t('close', { defaultValue: 'Close' })} onClick={onClose}>
          <Icon as={CloseIcon} />
        </CloseButton>
      </chakra.div>

      <chakra.div ref={bodyRef} css={styles.body}>
        <Text css={styles.bubble}>
          {conversation.firstName
            ? t('help.greeting', {
                defaultValue: 'Hello, {{name}}. Tell us what you need in one message and we reply by email.',
                name: conversation.firstName,
              })
            : t('help.greeting_no_name', {
                defaultValue: 'Hello. Tell us what you need in one message and we reply by email.',
              })}
        </Text>
        <ContactOptions />
        {message && <Text css={styles.own}>{message}</Text>}
        {(phase === 'name' || (phase === 'sending' && message)) && (
          <Text role='status' css={styles.bubble}>
            {t('help.ask_name', { defaultValue: "Before we send that, what's your name?" })}
          </Text>
        )}
        {phase === 'sent' && (
          <Text role='status' css={styles.bubble}>
            {conversation.email
              ? t('help.confirmation', {
                  defaultValue: 'Thanks. We have your message and will reply to {{email}}.',
                  email: conversation.email,
                })
              : t('help.confirmation_generic', {
                  defaultValue: 'Thanks. We have your message and will reply by email.',
                })}
          </Text>
        )}
        {phase === 'error' && (
          <chakra.div css={styles.failure}>
            <Text role='alert' css={styles.bubble}>
              {t('help.error', { defaultValue: "Sorry, we couldn't send your message. Please try again." })}
            </Text>
            <Button variant='outline' size='aside' disabled={!conversation.canSend} onClick={conversation.send}>
              {t('help.retry', { defaultValue: 'Try again' })}
            </Button>
          </chakra.div>
        )}
      </chakra.div>

      {phase === 'sent' ? (
        <chakra.div css={styles.done}>
          <chakra.span css={styles.status}>{t('help.sent', { defaultValue: 'Message sent' })}</chakra.span>
          <Button ref={setFocus} variant='outline' size='aside' onClick={conversation.startNewRequest}>
            {t('help.send_another', { defaultValue: 'Send another' })}
          </Button>
        </chakra.div>
      ) : (
        <Compose conversation={conversation} inputRef={setFocus} />
      )}
    </chakra.div>
  )
}

const Compose = ({
  conversation,
  inputRef,
}: {
  conversation: HelpConversation
  inputRef: Ref<HTMLTextAreaElement>
}) => {
  const { t } = useTranslation()
  const styles = useSlotRecipe({ key: 'messagePanel' })()
  const askingName = conversation.phase === 'name'
  const label = askingName
    ? t('help.name_label', { defaultValue: 'Your name' })
    : t('help.message_label', { defaultValue: 'Your message' })

  // A send files a whole ticket, so plain Enter only adds a line.
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault()
      conversation.send()
    }
  }

  return (
    <chakra.div css={styles.compose}>
      <Textarea
        ref={inputRef}
        size='compact'
        rows={2}
        value={conversation.draft}
        readOnly={conversation.phase === 'sending'}
        onChange={(event) => conversation.setDraft(event.target.value)}
        onKeyDown={onKeyDown}
        aria-label={label}
        placeholder={askingName ? label : t('help.placeholder', { defaultValue: 'Write your message…' })}
      />
      <Button
        variant='send'
        loading={conversation.phase === 'sending'}
        disabled={!conversation.canSend}
        onClick={conversation.send}
      >
        {t('help.send', { defaultValue: 'Send' })}
      </Button>
    </chakra.div>
  )
}

const ContactOptions = () => {
  const { t } = useTranslation()
  const styles = useSlotRecipe({ key: 'messagePanel' })()
  const { CALCOM_EVENT_SLUG, WHATSAPP_PHONE_NUMBER } = useAppEnv()
  const phone = (WHATSAPP_PHONE_NUMBER ?? '').replace(/\D/g, '')

  if (!CALCOM_EVENT_SLUG && !phone) return null

  return (
    <chakra.div css={styles.offer}>
      <chakra.span css={styles.offerLabel}>{t('help.talk', { defaultValue: 'Prefer to talk?' })}</chakra.span>
      <Box css={styles.actions}>
        {CALCOM_EVENT_SLUG && (
          <BookerModalButton
            trigger={
              <Button variant='outline' size='aside'>
                {t('help.book_call', { defaultValue: 'Book a call' })}
              </Button>
            }
          />
        )}
        {phone && (
          <Button asChild variant='outline' size='aside'>
            <a href={`https://wa.me/${phone}`} target='_blank' rel='noopener noreferrer'>
              WhatsApp
            </a>
          </Button>
        )}
      </Box>
    </chakra.div>
  )
}
