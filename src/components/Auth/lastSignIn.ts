// Only the method is kept, never who signed in, so it survives logout on a shared browser.
const KEY = 'vocdoni.signin.last'

export type SignInMethod = 'password' | 'google' | 'passkey'

const METHODS: readonly SignInMethod[] = ['password', 'google', 'passkey']

export const getLastSignInMethod = (): SignInMethod | null => {
  try {
    const value = localStorage.getItem(KEY)
    return METHODS.includes(value as SignInMethod) ? (value as SignInMethod) : null
  } catch {
    return null
  }
}

export const setLastSignInMethod = (method: SignInMethod) => {
  try {
    localStorage.setItem(KEY, method)
  } catch {}
}
