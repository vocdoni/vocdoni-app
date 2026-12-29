import { SessionStorageKeys } from '~constants'

const PREFIX = `${SessionStorageKeys.HelpDraft}.`

/** Where an organization's unsent help message is kept. */
export const helpDraftKey = (address: string) => `${PREFIX}${address}`

/** Drops every unsent help message, so whoever signs in next on this tab never finds one. */
export const clearHelpDrafts = () => {
  // Storage can throw (sandboxed iframe, browser blocking site data); clear silently.
  try {
    for (let index = sessionStorage.length - 1; index >= 0; index--) {
      const key = sessionStorage.key(index)
      if (key?.startsWith(PREFIX)) sessionStorage.removeItem(key)
    }
  } catch {}
}
