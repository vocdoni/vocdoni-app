import type { MultiLangString } from '@vocdoni/api-types'
import type { ProcessMetadata, ProcessMetadataChoice } from '~queries/process-metadata'

export type ContentChoiceForm = { title: string; description: string; image: string }
export type ContentQuestionForm = { title: string; description: string; choices: ContentChoiceForm[] }
/** The texts of a published process as the edit form holds them: one string per field, in its default language. */
export type ContentForm = { title: string; description: string; streamUri: string; questions: ContentQuestionForm[] }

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
  /** 1-based, as the organiser reads them. */
  question?: number
  choice?: number
  before: string
  after: string
}

// The wizard writes every text under `default`; other languages, if any, are left as stored.
const plain = (value: MultiLangString | string | undefined): string =>
  typeof value === 'string' ? value : (value?.default ?? Object.values(value ?? {}).find(Boolean) ?? '')

const relabel = (value: MultiLangString | string | undefined, next: string): MultiLangString =>
  typeof value === 'object' && value ? { ...value, default: next } : { default: next }

const imageOf = (choice: ProcessMetadataChoice) => {
  const image = choice.meta?.image
  return typeof image === 'string' ? image : (image?.default ?? '')
}

export const toContentForm = (metadata: ProcessMetadata): ContentForm => ({
  title: plain(metadata.title),
  description: plain(metadata.description),
  streamUri: metadata.streamUri ?? '',
  questions: metadata.questions.map((question) => ({
    title: plain(question.title),
    description: plain(question.description),
    choices: question.choices.map((choice) => ({
      title: plain(choice.title),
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
  const initial = toContentForm(stored)
  const optional = (value: MultiLangString | undefined, before: string, after: string) =>
    after === before ? value : after.trim() ? relabel(value, after) : undefined
  return {
    ...stored,
    title: form.title === initial.title ? stored.title : relabel(stored.title, form.title.trim()),
    description: optional(stored.description, initial.description, form.description),
    streamUri: form.streamUri === initial.streamUri ? stored.streamUri : form.streamUri.trim() || undefined,
    questions: stored.questions.map((question, q) => {
      const edited = form.questions[q]
      const was = initial.questions[q]
      return {
        ...question,
        title: edited.title === was.title ? question.title : relabel(question.title, edited.title.trim()),
        description: optional(question.description, was.description, edited.description),
        choices: question.choices.map((choice, c) => {
          const next = edited.choices[c]
          const before = was.choices[c]
          const title = next.title === before.title ? choice.title : relabel(choice.title, next.title.trim())
          const { meta, ...rest } = choice
          if (next.description === before.description && next.image === before.image) return { ...rest, title }
          return {
            ...rest,
            title,
            meta: { ...meta, description: next.description.trim() || undefined, image: next.image || undefined },
          }
        }),
      }
    }),
  }
}

/** Every field the form changed, in the order the form shows them. */
export const contentChanges = (initial: ContentForm, current: ContentForm): ContentChange[] => {
  const changes: ContentChange[] = []
  const add = (change: Omit<ContentChange, 'before' | 'after'>, before: string, after: string) => {
    if (before !== after) changes.push({ ...change, before, after })
  }
  add({ path: 'title', field: 'title' }, initial.title, current.title)
  add({ path: 'description', field: 'description' }, initial.description, current.description)
  add({ path: 'streamUri', field: 'streamUri' }, initial.streamUri, current.streamUri)
  initial.questions.forEach((was, q) => {
    const now = current.questions[q]
    const question = q + 1
    add({ path: `questions.${q}.title`, field: 'questionTitle', question }, was.title, now.title)
    add(
      { path: `questions.${q}.description`, field: 'questionDescription', question },
      was.description,
      now.description
    )
    was.choices.forEach((before, c) => {
      const after = now.choices[c]
      const at = `questions.${q}.choices.${c}`
      const choice = c + 1
      add({ path: `${at}.title`, field: 'choiceTitle', question, choice }, before.title, after.title)
      add(
        { path: `${at}.description`, field: 'choiceDescription', question, choice },
        before.description,
        after.description
      )
      add({ path: `${at}.image`, field: 'choiceImage', question, choice }, before.image, after.image)
    })
  })
  return changes
}
