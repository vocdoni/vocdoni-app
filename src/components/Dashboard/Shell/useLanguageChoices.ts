import { usePublicLanguageRouting } from '~i18n/usePublicLanguageRouting'
import { useLanguagesEnv } from '~src/app-env'

export type LanguageChoice = {
  code: string
  /** The language's own name. */
  name: string
}

/** The offered languages, sorted by code so non-Latin names stay in place, and the way to apply one. */
export const useLanguageChoices = () => {
  const { currentLanguage, navigateToLanguage } = usePublicLanguageRouting()
  const languages: LanguageChoice[] = Object.entries(useLanguagesEnv())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([code, name]) => ({ code, name }))
  // A region variant may be reported as 'pt-BR' for the 'pt-br' key
  const current = languages.find(({ code }) => code.toLowerCase() === currentLanguage?.toLowerCase())

  return { languages, current, choose: navigateToLanguage }
}

/** The name in little room: a region's name in parentheses gives way to its code ("Português BR"). */
export const shortLanguageName = ({ code, name }: LanguageChoice) => {
  const region = code.split('-')[1]
  return region ? `${name.replace(/\s*\(.*\)$/, '')} ${region.toUpperCase()}` : name
}
