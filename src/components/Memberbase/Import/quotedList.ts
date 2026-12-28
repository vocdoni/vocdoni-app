import type { TFunction } from 'i18next'

/** Joins names as a list in the language's way, each one in the language's quotation marks. */
export const quotedList = (t: TFunction, language: string, names: string[]): string =>
  new Intl.ListFormat(language, { style: 'long', type: 'conjunction' }).format(
    names.map((name) => t('members.import.quoted', { value: name, defaultValue: '“{{value}}”' }))
  )
