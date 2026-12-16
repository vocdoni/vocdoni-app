import type { MemberLabel } from '~src/queries/labels'

export const LABEL_NAME_MAX_LENGTH = 28

// NFC first, so an accent typed as two characters counts as one, as the backend counts it.
export const normalizeLabelName = (name: string): string => name.normalize('NFC').trim().replace(/\s+/g, ' ')

// Accents and case are ignored, so "Urgent" and "urgent" clash, as do "Café" and "cafe".
const comparableName = (name: string): string =>
  normalizeLabelName(name)
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .toLowerCase()

const isTaken = (name: string, labels: MemberLabel[], exceptId?: string): boolean =>
  labels.some((label) => label.id !== exceptId && comparableName(label.name) === comparableName(name))

export type LabelNameError = 'required' | 'too_long' | 'duplicate'

// `exceptId` is the label being renamed, so it does not clash with its own name.
export const labelNameError = (name: string, labels: MemberLabel[], exceptId?: string): LabelNameError | null => {
  const normalized = normalizeLabelName(name)
  if (!normalized) return 'required'
  if (Array.from(normalized).length > LABEL_NAME_MAX_LENGTH) return 'too_long'
  if (isTaken(normalized, labels, exceptId)) return 'duplicate'
  return null
}
