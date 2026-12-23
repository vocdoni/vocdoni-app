import type { ProcessMetadata } from '~queries/process-metadata'
import { contentChanges, contentLanguages, toContentForm, toProcessMetadata } from './content-form'

const STORED: ProcessMetadata = {
  title: { default: 'Assembly', ca: 'Assemblea' },
  header: 'https://img/header.png',
  streamUri: 'https://youtu.be/abc',
  questions: [
    {
      title: { default: 'Board', es: 'Junta' },
      description: { default: 'Pick one' },
      choices: [
        { title: { default: 'Laia' }, meta: { description: 'Treasurer', image: { default: 'https://img/laia.png' } } },
        { title: { default: 'Pau' }, meta: { description: '', image: 'https://img/pau.png', extra: 1 } },
      ],
    },
  ],
}

describe('content form', () => {
  it('lists every language any text carries, default first', () => {
    expect(contentLanguages(STORED)).toEqual(['default', 'ca', 'es'])
    expect(contentLanguages({ ...STORED, title: { default: 'A' }, questions: [] })).toEqual(['default'])
  })

  it('reads every text in each language, missing translations empty, and images as their URL', () => {
    expect(toContentForm(STORED)).toEqual({
      title: { default: 'Assembly', ca: 'Assemblea', es: '' },
      description: { default: '', ca: '', es: '' },
      streamUri: 'https://youtu.be/abc',
      questions: [
        {
          title: { default: 'Board', ca: '', es: 'Junta' },
          description: { default: 'Pick one', ca: '', es: '' },
          choices: [
            { title: { default: 'Laia', ca: '', es: '' }, description: 'Treasurer', image: 'https://img/laia.png' },
            { title: { default: 'Pau', ca: '', es: '' }, description: '', image: 'https://img/pau.png' },
          ],
        },
      ],
    })
  })

  it('sends the stored content back untouched when nothing changed, without any meta', () => {
    const sent = toProcessMetadata(STORED, toContentForm(STORED))
    expect(sent.title).toBe(STORED.title)
    expect(sent.questions[0].title).toBe(STORED.questions[0].title)
    expect(sent.header).toBe(STORED.header)
    expect(sent.streamUri).toBe(STORED.streamUri)
    expect(sent.questions[0].choices.every((choice) => !('meta' in choice))).toBe(true)
  })

  it('writes each edited language, adds a new translation, drops an emptied one, and replaces a changed meta', () => {
    const form = toContentForm(STORED)
    form.title = { default: 'Assembly 2026 ', ca: 'Assemblea 2026', es: 'Asamblea 2026' }
    form.streamUri = ''
    form.questions[0].title.es = ''
    form.questions[0].description.default = ''
    form.questions[0].choices[1].image = 'https://img/pau-2.png'
    const sent = toProcessMetadata(STORED, form)

    expect(sent.title).toEqual({ default: 'Assembly 2026', ca: 'Assemblea 2026', es: 'Asamblea 2026' })
    expect(sent.questions[0].title).toEqual({ default: 'Board' })
    expect(sent.streamUri).toBeUndefined()
    expect(sent.questions[0].description).toBeUndefined()
    expect(sent.questions[0].choices[0]).not.toHaveProperty('meta')
    expect(sent.questions[0].choices[1].meta).toEqual({
      description: undefined,
      image: 'https://img/pau-2.png',
      extra: 1,
    })
  })

  it('lists the changes in form order, one per language, with 1-based numbers and the form path', () => {
    const initial = toContentForm(STORED)
    const current = toContentForm(STORED)
    current.questions[0].choices[1].title.default = 'Pau R.'
    current.title.ca = 'Assemblea 2026'
    current.questions[0].choices[0].image = ''

    expect(contentChanges(initial, current)).toEqual([
      { path: 'title.ca', field: 'title', lang: 'ca', before: 'Assemblea', after: 'Assemblea 2026' },
      {
        path: 'questions.0.choices.0.image',
        field: 'choiceImage',
        question: 1,
        choice: 1,
        before: 'https://img/laia.png',
        after: '',
      },
      {
        path: 'questions.0.choices.1.title.default',
        field: 'choiceTitle',
        lang: 'default',
        question: 1,
        choice: 2,
        before: 'Pau',
        after: 'Pau R.',
      },
    ])
  })
})
