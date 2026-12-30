import type { MultiLangString } from '@vocdoni/api-types'
import type { ProcessMetadata, ProcessMetadataChoice } from '~queries/process-metadata'

/** One text in every language the vote carries, keyed like a MultiLangString (`default` first). */
export type ContentTexts = Record<string, string>
export type ContentChoiceForm = { title: ContentTexts; description: string; image: string }
export type ContentQuestionForm = { title: ContentTexts; description: ContentTexts; choices: ContentChoiceForm[] }
/** The content of a published process as the edit form holds it; option descriptions and images have no languages. */
export type ContentForm = {
  title: ContentTexts
  description: ContentTexts
  streamUri: string
  questions: ContentQuestionForm[]
}

export type ContentField =
  | 'title'
  | 'description'
  | 'streamUri'
  | 'questionTitle'
  | 'questionDescription'
  | 'choiceTitle'
  | 'choiceDescription'
  | 'choiceImage'

/** One field that differs from the stored content; `path` is its form field name. */
export type ContentChange = {
  path: string
  field: ContentField
  /** The language of a translated text; absent for fields without languages. */
  lang?: string
  /** 1-based, as the organiser reads them. */
  question?: number
  choice?: number
  before: string
  after: string
}

export const DEFAULT_LANG = 'default'

type Texty = MultiLangString | string | undefined

const textsOf = (value: Texty): Record<string, string> =>
  typeof value === 'string' ? { [DEFAULT_LANG]: value } : Object.fromEntries(Object.entries(value ?? {}))

/** Every language any text of the vote carries, `default` first, so no translation is left behind on an edit. */
export const contentLanguages = (metadata: ProcessMetadata): string[] => {
  const found = new Set<string>()
  const add = (value: Texty) => Object.keys(textsOf(value)).forEach((lang) => found.add(lang))
  add(metadata.title)
  add(metadata.description)
  metadata.questions.forEach((question) => {
    add(question.title)
    add(question.description)
    question.choices.forEach((choice) => add(choice.title))
  })
  found.delete(DEFAULT_LANG)
  return [DEFAULT_LANG, ...[...found].sort()]
}

const formTexts = (value: Texty, langs: string[]): ContentTexts => {
  const texts = textsOf(value)
  return Object.fromEntries(langs.map((lang) => [lang, texts[lang] ?? '']))
}

const sameTexts = (a: ContentTexts, b: ContentTexts) => Object.keys(a).every((lang) => a[lang] === b[lang])

/** Whether an option's texts and image are the same, in every language. */
export const sameChoice = (a: ContentChoiceForm, b: ContentChoiceForm) =>
  sameTexts(a.title, b.title) && a.description === b.description && a.image === b.image

/** The stored value with the form's texts in place; an empty translation is dropped, as is a text left empty. */
const withTexts = (value: Texty, texts: ContentTexts): MultiLangString | undefined => {
  const next: Record<string, string> = typeof value === 'object' && value ? { ...value } : {}
  for (const [lang, text] of Object.entries(texts)) {
    if (text.trim()) next[lang] = text.trim()
    else delete next[lang]
  }
  return Object.keys(next).length ? (next as MultiLangString) : undefined
}

/** The image as voters see it: its cut, when it has one. */
const imageOf = (choice: ProcessMetadataChoice) => {
  const image = choice.meta?.image
  return typeof image === 'string' ? image : (image?.thumbnail ?? image?.default ?? '')
}

export const toContentForm = (metadata: ProcessMetadata, langs = contentLanguages(metadata)): ContentForm => ({
  title: formTexts(metadata.title, langs),
  description: formTexts(metadata.description, langs),
  streamUri: metadata.streamUri ?? '',
  questions: metadata.questions.map((question) => ({
    title: formTexts(question.title, langs),
    description: formTexts(question.description, langs),
    choices: question.choices.map((choice) => ({
      title: formTexts(choice.title, langs),
      description: choice.meta?.description ?? '',
      image: imageOf(choice),
    })),
  })),
})

/**
 * The PUT body for an edited form: the stored content with the form's texts in place. A choice's `meta` is sent only
 * when its description or image changed, since a sent `meta` replaces the stored one whole.
 */
export const toProcessMetadata = (stored: ProcessMetadata, form: ContentForm): ProcessMetadata => {
  const initial = toContentForm(stored, Object.keys(form.title))
  const texts = <T extends Texty>(value: T, before: ContentTexts, after: ContentTexts) =>
    sameTexts(before, after) ? value : withTexts(value, after)
  return {
    ...stored,
    title: texts(stored.title, initial.title, form.title) ?? stored.title,
    description: texts(stored.description, initial.description, form.description),
    streamUri: form.streamUri === initial.streamUri ? stored.streamUri : form.streamUri.trim() || undefined,
    questions: stored.questions.map((question, q) => {
      const edited = form.questions[q]
      const was = initial.questions[q]
      return {
        ...question,
        title: texts(question.title, was.title, edited.title) ?? question.title,
        description: texts(question.description, was.description, edited.description),
        choices: question.choices.map((choice, c) => {
          const next = edited.choices[c]
          const before = was.choices[c]
          const title = texts(choice.title, before.title, next.title) ?? choice.title
          const { meta, ...rest } = choice
          if (next.description === before.description && next.image === before.image) return { ...rest, title }
          return {
            ...rest,
            title,
            meta: {
              ...meta,
              description: next.description.trim() || undefined,
              // An image left alone keeps its cut and its original.
              image: next.image === before.image ? meta?.image : next.image || undefined,
            },
          }
        }),
      }
    }),
  }
}

/** Every field the form changed, in the order the form shows them, each language of a text on its own. */
export const contentChanges = (initial: ContentForm, current: ContentForm): ContentChange[] => {
  const changes: ContentChange[] = []
  const langs = Object.keys(initial.title)
  const add = (change: Omit<ContentChange, 'before' | 'after'>, before: string, after: string | undefined) => {
    if (after !== undefined && before !== after) changes.push({ ...change, before, after })
  }
  const addTexts = (
    change: Omit<ContentChange, 'before' | 'after' | 'lang'>,
    before: ContentTexts,
    after: ContentTexts | undefined
  ) =>
    langs.forEach((lang) =>
      add({ ...change, path: `${change.path}.${lang}`, lang }, before[lang] ?? '', after?.[lang] ?? before[lang])
    )
  addTexts({ path: 'title', field: 'title' }, initial.title, current.title)
  addTexts({ path: 'description', field: 'description' }, initial.description, current.description)
  add({ path: 'streamUri', field: 'streamUri' }, initial.streamUri, current.streamUri)
  initial.questions.forEach((was, q) => {
    const now = current.questions?.[q]
    const question = q + 1
    addTexts({ path: `questions.${q}.title`, field: 'questionTitle', question }, was.title, now?.title)
    addTexts(
      { path: `questions.${q}.description`, field: 'questionDescription', question },
      was.description,
      now?.description
    )
    was.choices.forEach((before, c) => {
      const after = now?.choices?.[c]
      const at = `questions.${q}.choices.${c}`
      const choice = c + 1
      addTexts({ path: `${at}.title`, field: 'choiceTitle', question, choice }, before.title, after?.title)
      add(
        { path: `${at}.description`, field: 'choiceDescription', question, choice },
        before.description,
        after?.description
      )
      add({ path: `${at}.image`, field: 'choiceImage', question, choice }, before.image, after?.image)
    })
  })
  return changes
}

const TITLES: ReadonlySet<ContentField> = new Set(['title', 'questionTitle', 'choiceTitle'])

/** A title emptied in the vote's main language: the one text a vote cannot do without. */
export const isMissingTitle = ({ field, lang, after }: ContentChange) =>
  lang === DEFAULT_LANG && TITLES.has(field) && !after.trim()
