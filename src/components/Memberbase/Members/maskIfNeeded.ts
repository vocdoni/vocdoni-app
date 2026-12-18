export const MASK_DOTS = '•••'

const maskedFields = new Set<string>(['phone', 'password'])

// value may be undefined for optional/empty member fields, so guard it before
// returning so the function always resolves to a string.
// The national ID keeps its last four characters, enough to tell two members apart.
export const maskIfNeeded = (fieldId: string, value?: string): string => {
  if (!value) return ''
  if (fieldId === 'nationalId') return `${MASK_DOTS}${value.slice(-4)}`
  if (!maskedFields.has(fieldId)) return value
  return '*********'
}
