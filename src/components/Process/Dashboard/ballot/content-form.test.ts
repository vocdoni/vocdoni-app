import type { ProcessMetadata } from '~queries/process-metadata'
import { contentChanges, toContentForm, toProcessMetadata } from './content-form'

const STORED: ProcessMetadata = {
  title: { default: 'Assembly', ca: 'Assemblea' },
  header: 'https://img/header.png',
  streamUri: 'https://youtu.be/abc',
  questions: [
    {
      title: { default: 'Board' },
      description: { default: 'Pick one' },
      choices: [
        { title: { default: 'Laia' }, meta: { description: 'Treasurer', image: { default: 'https://img/laia.png' } } },
        { title: { default: 'Pau' }, meta: { description: '', image: 'https://img/pau.png', extra: 1 } },
      ],
    },
  ],
}

describe('content form', () => {
  it('reads every text in its default language, and images as their URL', () => {
    expect(toContentForm(STORED)).toEqual({
      title: 'Assembly',
      description: '',
      streamUri: 'https://youtu.be/abc',
      questions: [
        {
          title: 'Board',
          description: 'Pick one',
          choices: [
            { title: 'Laia', description: 'Treasurer', image: 'https://img/laia.png' },
            { title: 'Pau', description: '', image: 'https://img/pau.png' },
          ],
        },
      ],
    })
  })

  it('sends the stored content back untouched when nothing changed, without any meta', () => {
    const sent = toProcessMetadata(STORED, toContentForm(STORED))
    expect(sent.title).toBe(STORED.title)
    expect(sent.header).toBe(STORED.header)
    expect(sent.streamUri).toBe(STORED.streamUri)
    expect(sent.questions[0].choices.every((choice) => !('meta' in choice))).toBe(true)
  })

  it('writes an edited text under default, keeps other languages, and replaces a meta only when it changed', () => {
    const form = toContentForm(STORED)
    form.title = 'Assembly 2026 '
    form.streamUri = ''
    form.questions[0].description = ''
    form.questions[0].choices[1].image = 'https://img/pau-2.png'
    const sent = toProcessMetadata(STORED, form)

    expect(sent.title).toEqual({ default: 'Assembly 2026', ca: 'Assemblea' })
    expect(sent.streamUri).toBeUndefined()
    expect(sent.questions[0].description).toBeUndefined()
    expect(sent.questions[0].choices[0]).not.toHaveProperty('meta')
    expect(sent.questions[0].choices[1].meta).toEqual({
      description: undefined,
      image: 'https://img/pau-2.png',
      extra: 1,
    })
  })

  it('lists the changes in form order, with 1-based numbers and the form path', () => {
    const initial = toContentForm(STORED)
    const current = toContentForm(STORED)
    current.questions[0].choices[1].title = 'Pau R.'
    current.title = 'Assembly 2026'
    current.questions[0].choices[0].image = ''

    expect(contentChanges(initial, current)).toEqual([
      { path: 'title', field: 'title', before: 'Assembly', after: 'Assembly 2026' },
      {
        path: 'questions.0.choices.0.image',
        field: 'choiceImage',
        question: 1,
        choice: 1,
        before: 'https://img/laia.png',
        after: '',
      },
      {
        path: 'questions.0.choices.1.title',
        field: 'choiceTitle',
        question: 1,
        choice: 2,
        before: 'Pau',
        after: 'Pau R.',
      },
    ])
  })
})
