import { useLocalStorage } from '@uidotdev/usehooks'
import { createContext, type PropsWithChildren, type RefObject, useContext, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { useIsDesktop } from '~components/ui/useIsMobile'
import { LocalStorageKeys } from '~constants'

export type Shell = {
  /** The sidebar shows icons only. Always false below `lg`, where the drawer shows the full menu. */
  collapsed: boolean
  toggleCollapsed: () => void
  drawerOpen: boolean
  openDrawer: () => void
  closeDrawer: () => void
  /** The top bar's menu button: where focus goes when what the drawer opened closes. */
  menuButtonRef: RefObject<HTMLButtonElement | null>
  /** The sidebar, for what floats beside it but comes right after it in the tab order. */
  sidebarRef: RefObject<HTMLElement | null>
}

const ShellContext = createContext<Shell | undefined>(undefined)

export const ShellProvider = ({ children }: PropsWithChildren) => {
  const [stored, setStored] = useLocalStorage(LocalStorageKeys.DashboardMenuReduced, false)
  // The dashboard is client-only, so the screen is read on the first render and the sidebar never flashes expanded.
  const isDesktop = useIsDesktop({ ssr: false })
  const { pathname } = useLocation()
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const sidebarRef = useRef<HTMLElement>(null)
  // The path the drawer was opened on: leaving it, or reaching `lg`, closes the drawer.
  const [openedOn, setOpenedOn] = useState<string>()

  if (openedOn !== undefined && (openedOn !== pathname || isDesktop)) setOpenedOn(undefined)

  const shell: Shell = {
    collapsed: stored && isDesktop,
    toggleCollapsed: () => setStored((previous) => !previous),
    drawerOpen: openedOn !== undefined,
    openDrawer: () => setOpenedOn(pathname),
    closeDrawer: () => setOpenedOn(undefined),
    menuButtonRef,
    sidebarRef,
  }

  return <ShellContext.Provider value={shell}>{children}</ShellContext.Provider>
}

export const useShell = (): Shell => {
  const shell = useContext(ShellContext)
  if (!shell) throw new Error('useShell needs a ShellProvider')
  return shell
}

export const useIsInShell = (): boolean => useContext(ShellContext) !== undefined
