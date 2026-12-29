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
import { useLocation } from 'react-router'
import { useAuth } from '~components/Auth/useAuth'
import { useCookieConsentPending } from '~components/Cookies/useCookieConsentPending'
import { useIsDesktop } from '~components/ui/useIsMobile'
import { SessionStorageKeys } from '~constants'
import { onAppError } from '~utils/app-errors'
import { HelpPanel } from './HelpPanel'
import { useShell } from './ShellProvider'
import { type HelpConversation, useHelpConversation } from './useHelpConversation'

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
  conversation: HelpConversation
}

// `used`: help has been opened since the frame mounted.
type State = { open: boolean; used: boolean; nudge?: { bubble: boolean } }
type Action = 'open' | 'close' | 'timed-nudge' | 'error-nudge' | 'bubble-gone' | 'clear'

const reducer = (state: State, action: Action): State => {
  switch (action) {
    case 'open':
      return { open: true, used: true }
    case 'close':
      return { ...state, open: false }
    case 'timed-nudge':
      // Who has already found help needs no reminder; an error is still worth one.
      return state.used ? state : { ...state, nudge: { bubble: true } }
    case 'error-nudge':
      return state.open ? state : { ...state, nudge: { bubble: true } }
    case 'bubble-gone':
      return { ...state, nudge: { bubble: false } }
    case 'clear':
      return { ...state, nudge: undefined }
  }
}

const HelpContext = createContext<Help | null | undefined>(undefined)

/** `null` without a selected organization: tickets are per organization, so there is no help to offer. */
export const useHelp = (): Help | null => {
  const help = useContext(HelpContext)
  if (help === undefined) throw new Error('useHelp needs a HelpProvider')
  return help
}

/** Help's state for the whole frame, and the dialog that holds its panel below `lg`. */
export const HelpProvider = ({ children }: PropsWithChildren) => {
  const [state, dispatch] = useReducer(reducer, { open: false, used: false })
  const { currentAddress } = useAuth()
  const enabled = !!currentAddress
  const [dismissed, setDismissed] = useSessionStorage(SessionStorageKeys.HelpNudgeDismissed, false)
  const isDesktop = useIsDesktop({ ssr: false })
  const conversation = useHelpConversation()

  useEffect(() => {
    if (!enabled) return
    const id = setTimeout(() => dispatch('timed-nudge'), NUDGE_DELAY_MS)
    return () => clearTimeout(id)
  }, [enabled])

  // A layout effect, so it listens before a page that fails as the frame mounts reports it.
  useLayoutEffect(() => (enabled ? onAppError(() => dispatch('error-nudge')) : undefined), [enabled])

  // The cookie banner lies over where the bubble goes: it waits for the answer, and its time runs from then.
  const bannerInTheWay = useCookieConsentPending()
  const bubbleShown = !!state.nudge?.bubble && !bannerInTheWay
  useEffect(() => {
    if (!bubbleShown) return
    const id = setTimeout(() => dispatch('bubble-gone'), BUBBLE_MS)
    return () => clearTimeout(id)
  }, [bubbleShown, state.nudge])

  // Below `lg` the dialog covers the page: going back must not change it underneath.
  const { pathname } = useLocation()
  const shownOn = useRef(pathname)
  useEffect(() => {
    if (shownOn.current === pathname) return
    shownOn.current = pathname
    if (!isDesktop) dispatch('close')
  }, [pathname, isDesktop])

  const dot = isDesktop && !dismissed && !!state.nudge

  const help: Help | null = enabled
    ? {
        open: state.open,
        setOpen: (open) => dispatch(open ? 'open' : 'close'),
        dot,
        bubble: dot && bubbleShown,
        dismissNudge: () => {
          setDismissed(true)
          dispatch('clear')
        },
        conversation,
      }
    : null

  return (
    <HelpContext.Provider value={help}>
      {children}
      {help && !isDesktop && <HelpDialog help={help} />}
    </HelpContext.Provider>
  )
}

const HelpDialog = ({ help: { open, setOpen, conversation } }: { help: Help }) => {
  const { t } = useTranslation()
  const { menuButtonRef } = useShell()
  const focusRef = useRef<HTMLElement>(null)

  return (
    <Dialog.Root
      variant='sheet'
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
            <HelpPanel conversation={conversation} focusRef={focusRef} onClose={() => setOpen(false)} />
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  )
}
