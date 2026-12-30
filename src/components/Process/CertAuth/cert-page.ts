// The voting page's own link, as the certificate flow shares it: the voter copies it to open elsewhere.
import { normalizePublicLanguageCandidate } from '~i18n/public-language'

/** This voting page without query or fragment: what the voter opens elsewhere. */
const pageUrl = () => window.location.origin + window.location.pathname

/** Copies the voting page's link; resolves to whether it worked. */
export const copyPageLink = (): Promise<'copied' | 'failed'> =>
  navigator.clipboard.writeText(pageUrl()).then(
    () => 'copied',
    () => 'failed'
  )

/** The voting page's path for a process, in the visitor's language when the app serves it. */
export const processPagePath = (processId: string, language: string, supportedLanguages: string[]) => {
  const lang = normalizePublicLanguageCandidate(language, supportedLanguages)
  return `${lang ? `/${lang}` : ''}/processes/${processId}`
}
