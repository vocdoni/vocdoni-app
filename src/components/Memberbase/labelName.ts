import type { MemberLabel } from '~src/queries/labels'

export const LABEL_NAME_MAX_LENGTH = 28

// The name as the backend stores it: NFC and trimmed, nothing else. It is checked and sent in this form.
export const normalizeLabelName = (name: string): string => name.normalize('NFC').trim()

// Accents and case are ignored, so "Urgent" and "urgent" clash, as do "Café" and "cafe". Only the combining marks
// U+0300 to U+036F are stripped, as the backend does, so other scripts keep their marks.
const comparableName = (name: string): string =>
  normalizeLabelName(name)
    .normalize('NFD')
    .replace(/[\u0300-\u036F]/g, '')
    .replace(/\s+/g, ' ')
    .toLowerCase()

const isTaken = (name: string, labels: MemberLabel[], exceptId?: string): boolean =>
  labels.some((label) => label.id !== exceptId && comparableName(label.name) === comparableName(name))

export type LabelNameError = 'required' | 'too_long' | 'invalid' | 'duplicate'

// `exceptId` is the label being renamed, so it does not clash with its own name.
export const labelNameError = (name: string, labels: MemberLabel[], exceptId?: string): LabelNameError | null => {
  const normalized = normalizeLabelName(name)
  if (!normalized) return 'required'
  if (Array.from(normalized).length > LABEL_NAME_MAX_LENGTH) return 'too_long'
  // Control and format characters, such as a tab or a zero-width space, are refused by the backend too
  if (/\p{Cc}|\p{Cf}/u.test(normalized)) return 'invalid'
  if (isTaken(normalized, labels, exceptId)) return 'duplicate'
  return null
}
