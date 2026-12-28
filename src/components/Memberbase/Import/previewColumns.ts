import type { MemberRecord } from './detectIssues'

const PREVIEW_FIELDS = ['memberNumber', 'name', 'surname', 'email', 'phone', 'birthDate'] as const
export type PreviewField = (typeof PREVIEW_FIELDS)[number]

/** The fields some member of the file has a value for, in display order: a column no member fills is not shown */
export const previewFields = (records: MemberRecord[]): PreviewField[] =>
  PREVIEW_FIELDS.filter((field) => records.some((record) => record[field]?.trim()))

/** How a joined name is titled: both parts, or the one the file has */
export const nameColumn = (fields: readonly PreviewField[]): 'full' | 'name' | 'surname' => {
  const hasName = fields.includes('name')
  const hasSurname = fields.includes('surname')
  if (hasName && !hasSurname) return 'name'
  if (hasSurname && !hasName) return 'surname'
  return 'full'
}
