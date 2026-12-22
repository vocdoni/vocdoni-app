import type { TFunction } from 'i18next'
import { ErrorCode, type FileRejection } from 'react-dropzone'
import { type ImageProblem, imageProblemMessage, imageProblemOf } from './image-problems'

const file = new File([], 'photo.png')
const refused = (...codes: ErrorCode[]): FileRejection => ({
  file,
  errors: codes.map((code) => ({ code, message: 'In English, for the console' })),
})

describe('imageProblemOf', () => {
  it.each<[string, File[], FileRejection[], ImageProblem | undefined]>([
    ['one image', [file], [], undefined],
    ['nothing at all, such as an empty folder', [], [], undefined],
    ['another type of file', [], [refused(ErrorCode.FileInvalidType)], 'type'],
    ['a heavy image', [], [refused(ErrorCode.FileTooLarge)], 'size'],
    ['a heavy file of another type', [], [refused(ErrorCode.FileInvalidType, ErrorCode.FileTooLarge)], 'type'],
    ['several images', [], [refused(ErrorCode.TooManyFiles), refused(ErrorCode.TooManyFiles)], 'several'],
    ['an image together with another type of file', [file], [refused(ErrorCode.FileInvalidType)], 'several'],
    ['several files of another type', [], Array(2).fill(refused(ErrorCode.FileInvalidType)), 'several'],
  ])('%s', (_, files, rejections, problem) => {
    expect(imageProblemOf(files, rejections)).toBe(problem)
  })
})

describe('imageProblemMessage', () => {
  const t = ((_: string, { defaultValue }: { defaultValue: string }) => defaultValue) as unknown as TFunction

  it.each<[ImageProblem, string, string]>([
    ['type', 'Only JPG or PNG images are accepted.', 'Only JPG or PNG images are accepted. The previous one is kept.'],
    [
      'size',
      'This file is over 25 MB. Choose a lighter one.',
      'This file is over 25 MB. Choose a lighter one. The previous one is kept.',
    ],
    ['several', 'Upload one file at a time.', 'Upload one file at a time. The previous one is kept.'],
    [
      'damaged',
      "This file can't be opened. It may be damaged. Choose another image.",
      "This file can't be opened. It may be damaged. Choose another image. The previous one is kept.",
    ],
    ['failed', 'The image could not be uploaded.', 'The new image could not be uploaded. The previous one is kept.'],
  ])('%s: says what happened, and that an image already there stays', (problem, first, replacing) => {
    expect(imageProblemMessage(t, problem, { replacing: false })).toBe(first)
    expect(imageProblemMessage(t, problem, { replacing: true })).toBe(replacing)
  })
})
