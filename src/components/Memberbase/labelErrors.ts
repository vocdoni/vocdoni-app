import type { TFunction } from 'i18next'
import { apiErrorDetails, ErrorCode, getApiErrorMessage } from '~components/Auth/api'
import type { LabelNameError } from './labelName'

export const labelNameErrorMessage = (t: TFunction, error: LabelNameError): string => {
  if (error === 'required') {
    return t('members.labels.name_error.required', { defaultValue: 'The label needs a name.' })
  }
  if (error === 'too_long') {
    return t('members.labels.name_error.too_long', {
      defaultValue: 'The name is too long. Keep it to 28 characters or fewer.',
    })
  }
  if (error === 'invalid') {
    return t('members.labels.name_error.invalid', {
      defaultValue: 'The name has characters that are not allowed, such as a tab or a line break.',
    })
  }
  return t('members.labels.name_error.duplicate', { defaultValue: 'You already have a label with this name.' })
}

// The backend answers 40037 (invalid data) for every bad input. Only these two whole messages mean a label is gone.
const missingLabelMessages = ['invalid data provided: label not found', 'invalid data provided: unknown label']

// Explains a refused label write (creating, renaming or assigning). Undefined when the error is none of them, and
// the caller shows its generic message.
export const labelWriteErrorMessage = (t: TFunction, error: unknown): string | undefined => {
  const code = apiErrorDetails(error)?.code
  const message = getApiErrorMessage(error) ?? ''
  if (code === ErrorCode.LabelNameAlreadyExists) return labelNameErrorMessage(t, 'duplicate')
  if (code === ErrorCode.MaxLabelsReached) {
    return t('members.labels.error.limit', {
      defaultValue: 'You have reached the limit of labels. Delete one to create another.',
    })
  }
  if (code === ErrorCode.InvalidData && missingLabelMessages.includes(message)) {
    return t('members.labels.error.not_found', {
      defaultValue: 'This label no longer exists. It may have been deleted elsewhere.',
    })
  }
  return undefined
}
