import { useProfile } from '~src/queries/account'

export type Person = { name: string; email: string }

/** Whoever is signed in, once their profile is known. */
export const usePerson = (): Person | undefined => {
  const { data: profile } = useProfile()
  if (!profile) return
  return { name: [profile.firstName, profile.lastName].filter(Boolean).join(' '), email: profile.email }
}
