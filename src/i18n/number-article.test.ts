import { numberWithArticle } from './number-article'

describe('numberWithArticle', () => {
  it.each([
    ['ca', 64, 'el 64'],
    ['ca', 1, "l'1"],
    ['ca', 11, "l'11"],
    ['ca', 1.5, "l'1,5"],
    ['ca', 100, 'el 100'],
    ['it', 64, 'il 64'],
    ['it', 8, "l'8"],
    ['it', 11, "l'11"],
    ['it', 85, "l'85"],
    ['it', 90, 'il 90'],
    ['en', 11, '11'],
  ])('%s %s reads "%s"', (language, value, expected) => {
    expect(numberWithArticle(value, language)).toBe(expected)
  })
})
