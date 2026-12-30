import { useTranslation } from 'react-i18next'
import { DEFAULT_LANG, type ContentChange } from './content-form'

/** A language's name in the organiser's language; `default` is the vote's main language. */
export const useLanguageName = () => {
  const { t, i18n } = useTranslation()
  return (lang: string) => {
    if (lang === DEFAULT_LANG) return t('votes.edit_content.lang_default', { defaultValue: 'Main language' })
    try {
      return new Intl.DisplayNames([i18n.language], { type: 'language' }).of(lang) ?? lang
    } catch {
      return lang
    }
  }
}

/** The organiser's name of a field, the same on the field, in the list of changes and in the review. */
export const useFieldLabel = () => {
  const { t } = useTranslation()
  return ({ field, question, choice }: Pick<ContentChange, 'field' | 'question' | 'choice'>): string => {
    switch (field) {
      case 'title':
        return t('votes.edit_content.field.title', { defaultValue: 'Vote title' })
      case 'description':
        return t('votes.edit_content.field.description', { defaultValue: 'Vote description' })
      case 'streamUri':
        return t('votes.edit_content.field.stream_uri', { defaultValue: 'Live video' })
      case 'questionTitle':
        return t('votes.edit_content.field.question_title', { defaultValue: 'Question {{question}} · title', question })
      case 'questionDescription':
        return t('votes.edit_content.field.question_description', {
          defaultValue: 'Question {{question}} · context',
          question,
        })
      case 'choiceTitle':
        return t('votes.edit_content.field.choice_title', {
          defaultValue: 'Question {{question}} · option {{choice}}',
          question,
          choice,
        })
      case 'choiceDescription':
        return t('votes.edit_content.field.choice_description', {
          defaultValue: 'Question {{question}} · option {{choice}} · description',
          question,
          choice,
        })
      case 'choiceImage':
        return t('votes.edit_content.field.choice_image', {
          defaultValue: 'Question {{question}} · option {{choice}} · image',
          question,
          choice,
        })
    }
  }
}

/** A changed field's name, with its language on a vote that carries more than one. */
export const useChangeLabel = (multilingual: boolean) => {
  const name = useLanguageName()
  const fieldLabel = useFieldLabel()
  return (change: Pick<ContentChange, 'field' | 'question' | 'choice' | 'lang'>) =>
    multilingual && change.lang ? `${fieldLabel(change)} · ${name(change.lang)}` : fieldLabel(change)
}
