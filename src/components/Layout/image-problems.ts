import type { TFunction } from 'i18next'
import { ErrorCode, type FileRejection } from 'react-dropzone'

/** Why an image was not taken or did not get stored. */
export type ImageProblem = 'type' | 'size' | 'several' | 'damaged' | 'failed'

export const imageAccept = {
  'image/png': ['.png'],
  'image/jpeg': ['.jpg', '.jpeg'],
}

/** Why a dropzone for a single image did not take what it was given, if it did not. */
export const imageProblemOf = (files: File[], rejections: FileRejection[]): ImageProblem | undefined => {
  if (!rejections.length) return undefined
  if (files.length + rejections.length > 1) return 'several'
  const isWrongType = rejections[0].errors.some(({ code }) => code === ErrorCode.FileInvalidType)
  return isWrongType ? 'type' : 'size'
}

/** What to tell the user. `replacing`: there was an image already, and it stays. */
export const imageProblemMessage = (
  t: TFunction,
  problem: ImageProblem,
  { replacing }: { replacing: boolean }
): string => {
  const messages: Record<ImageProblem, string> = {
    type: t('image_upload.error.type', { defaultValue: 'Only JPG or PNG images are accepted.' }),
    size: t('image_upload.error.size', { defaultValue: 'This file is over 25 MB. Choose a lighter one.' }),
    several: t('uploader.error.too_many_files', { defaultValue: 'Upload one file at a time.' }),
    damaged: t('image_upload.error.damaged', {
      defaultValue: "This file can't be opened. It may be damaged. Choose another image.",
    }),
    failed: replacing
      ? t('image_upload.error.replace_failed', { defaultValue: 'The new image could not be uploaded.' })
      : t('image_upload.error.failed', { defaultValue: 'The image could not be uploaded.' }),
  }
  const kept = t('image_upload.error.kept', { defaultValue: 'The previous one is kept.' })
  return replacing ? `${messages[problem]} ${kept}` : messages[problem]
}
