import { Dialog, Portal } from '@chakra-ui/react'
import { useSessionStorage } from '@uidotdev/usehooks'
import {
  createContext,
  type PropsWithChildren,
  useContext,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
} from 'react'
import { useTranslation } from 'react-i18next'
import { ChatPanel, type ChatFocusTarget } from '~components/SupportChat/ChatPanel'
import { type SupportConversation, useSupportChat } from '~components/SupportChat/useSupportChat'
import { useIsDesktop } from '~components/ui/useIsMobile'
import { SessionStorageKeys } from '~constants'
import { onAppError } from '~utils/app-errors'
import { useShell } from './ShellProvider'

const NUDGE_DELAY_MS = 30_000
const BUBBLE_MS = 12_000

type Help = {
  open: boolean
  setOpen: (open: boolean) => void
  /** The nudge's dot, and the bubble that comes with it for a while. Only from `lg`. */
  dot: boolean
  bubble: boolean
  /** "Not now": no more nudges this session. */
  dismissNudge: () => void
  chat: SupportConversation
}

type State = { open: boolean; nudge?: { bubble: boolean } }
type Action = 'open' | 'close' | 'nudge' | 'bubble-gone' | 'clear'

const reducer = (state: State, action: Action): State => {
  switch (action) {
    case 'open':
      return { open: true }
    case 'close':
      return { ...state, open: false }
    case 'nudge':
      return state.open ? state : { ...state, nudge: { bubble: true } }
    case 'bubble-gone':
      return { ...state, nudge: { bubble: false } }
    case 'clear':
      return { ...state, nudge: undefined }
  }
}

const HelpContext = createContext<Help | undefined>(undefined)

export const useHelp = (): Help => {
  const help = useContext(HelpContext)
  if (!help) throw new Error('useHelp needs a HelpProvider')
  return help
}

/** Help's state for the whole frame, and the dialog that holds its panel below `lg`. */
export const HelpProvider = ({ children }: PropsWithChildren) => {
  const [state, dispatch] = useReducer(reducer, { open: false })
  const [dismissed, setDismissed] = useSessionStorage(SessionStorageKeys.SupportChatTeaserDismissed, false)
  const isDesktop = useIsDesktop({ ssr: false })
  const chat = useSupportChat()

  useEffect(() => {
    const id = setTimeout(() => dispatch('nudge'), NUDGE_DELAY_MS)
    return () => clearTimeout(id)
  }, [])

  // A layout effect, so it listens before a page that fails as the frame mounts reports it.
  useLayoutEffect(() => onAppError(() => dispatch('nudge')), [])

  useEffect(() => {
    if (!state.nudge?.bubble) return
    const id = setTimeout(() => dispatch('bubble-gone'), BUBBLE_MS)
    return () => clearTimeout(id)
  }, [state.nudge])

  const dot = isDesktop && !dismissed && !!state.nudge

  const help: Help = {
    open: state.open,
    setOpen: (open) => dispatch(open ? 'open' : 'close'),
    dot,
    bubble: dot && !!state.nudge?.bubble,
    dismissNudge: () => {
      setDismissed(true)
      dispatch('clear')
    },
    chat,
  }

  return (
    <HelpContext.Provider value={help}>
      {children}
      {!isDesktop && <HelpDialog />}
    </HelpContext.Provider>
  )
}

const HelpDialog = () => {
  const { t } = useTranslation()
  const { open, setOpen, chat } = useHelp()
  const { menuButtonRef } = useShell()
  const focusRef = useRef<ChatFocusTarget>(null)

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(details) => setOpen(details.open)}
      lazyMount
      unmountOnExit
      initialFocusEl={() => focusRef.current}
      // The drawer's row is gone by now: back to the button that opened the drawer.
      finalFocusEl={() => menuButtonRef.current}
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content aria-label={t('help.title', { defaultValue: 'Vocdoni help' })}>
            <ChatPanel chat={chat} focusRef={focusRef} onClose={() => setOpen(false)} />
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  )
}
