// Storage keys of the wallet-based Google sign-in, cleared on load so its token and wallet seed
// do not linger in the browser.
const LOCAL_KEYS = ['authToken', 'authExpiry', 'authRegistered', 'localstorage-wallet-seed']
const SESSION_KEYS = ['session-wallet-encryption-key']

export const clearOAuthStorage = () => {
  // Storage can throw (sandboxed iframe, browser blocking site data); clear silently.
  try {
    if (typeof localStorage !== 'undefined') LOCAL_KEYS.forEach((key) => localStorage.removeItem(key))
  } catch {}
  try {
    if (typeof sessionStorage !== 'undefined') SESSION_KEYS.forEach((key) => sessionStorage.removeItem(key))
  } catch {}
}
