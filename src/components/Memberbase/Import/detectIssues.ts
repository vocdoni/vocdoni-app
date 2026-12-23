import { isValidMemberPassword } from '~utils/member-password'
import type { MemberFieldId } from '../fields'

/** A file row as member fields */
export type MemberRecord = Partial<Record<MemberFieldId, string>>

export type IssueKind = 'invalid_email' | 'invalid_phone' | 'no_name' | 'invalid_password'

/** A problem in a row, and the field that fixes it */
export type RowIssue = { kind: IssueKind; field: MemberFieldId }

export type DuplicateKey = 'memberNumber' | 'email' | 'nationalId'

/** Rows of the file that are the same person by one or more of `keys` */
export type DuplicateGroup = {
  /** Stable while the rows don't change: the first row's index and the keys */
  id: string
  keys: DuplicateKey[]
  /** Row indexes, in file order */
  rows: number[]
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE_PATTERN = /^\+?[1-9]\d{7,14}$/

/** A phone without the spaces, dashes, dots and brackets people type in it */
export const cleanPhone = (value: string) => value.replace(/[\s\-.()]/g, '')

export const isValidEmail = (value?: string) => Boolean(value && EMAIL_PATTERN.test(value.trim()))
export const isValidPhone = (value?: string) => Boolean(value && PHONE_PATTERN.test(cleanPhone(value)))

const filled = (value?: string) => Boolean(value?.trim())

/** A password set in the file that doesn't meet the requirements: its row isn't imported. */
export const hasInvalidPassword = (record: MemberRecord) =>
  filled(record.password) && !isValidMemberPassword(record.password!)

/** A row with neither a name nor a surname: it isn't imported, as a member needs one of the two. */
export const hasNoName = (record: MemberRecord) => !filled(record.name) && !filled(record.surname)

/** The problems of one row, in the order they're best fixed. */
export const rowIssues = (record: MemberRecord): RowIssue[] => {
  const issues: RowIssue[] = []
  if (hasNoName(record)) issues.push({ kind: 'no_name', field: 'name' })
  if (filled(record.email) && !isValidEmail(record.email)) issues.push({ kind: 'invalid_email', field: 'email' })
  if (filled(record.phone) && !isValidPhone(record.phone)) issues.push({ kind: 'invalid_phone', field: 'phone' })
  if (hasInvalidPassword(record)) issues.push({ kind: 'invalid_password', field: 'password' })
  return issues
}

const DUPLICATE_KEYS: DuplicateKey[] = ['memberNumber', 'email', 'nationalId']

// Inner runs of spaces collapse, as the server's name key does
const normalizeName = (value?: string) =>
  (value ?? '').trim().split(/\s+/).join(' ').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

const duplicateValue = (key: DuplicateKey, record: MemberRecord) => {
  const trimmed = record[key]?.trim()
  if (!trimmed) return ''
  if (key === 'email') {
    if (!isValidEmail(trimmed)) return ''
    // Families share an email: only the same name makes the same member
    return JSON.stringify([trimmed.toLowerCase(), normalizeName(record.name), normalizeName(record.surname)])
  }
  return trimmed.toUpperCase()
}

/**
 * Rows that share a member number, a valid email with the same name, or a national ID, joined through any
 * of these keys into one group. An email alone is shared by families: the server queues such a row for Members.
 */
export const findDuplicates = (records: MemberRecord[]): DuplicateGroup[] => {
  const parent = records.map((_, index) => index)
  const find = (index: number): number => (parent[index] === index ? index : (parent[index] = find(parent[index])))
  const keysOf = new Map<number, Set<DuplicateKey>>()

  for (const key of DUPLICATE_KEYS) {
    const firstWith = new Map<string, number>()
    records.forEach((record, index) => {
      const value = duplicateValue(key, record)
      if (!value) return
      const first = firstWith.get(value)
      if (first === undefined) {
        firstWith.set(value, index)
        return
      }
      parent[find(index)] = find(first)
      for (const row of [first, index]) keysOf.set(row, (keysOf.get(row) ?? new Set()).add(key))
    })
  }

  const groups = new Map<number, number[]>()
  records.forEach((_, index) => {
    if (!keysOf.has(index)) return
    const root = find(index)
    groups.set(root, [...(groups.get(root) ?? []), index])
  })

  return [...groups.values()].map((rows) => {
    const keys = DUPLICATE_KEYS.filter((key) => rows.some((row) => keysOf.get(row)?.has(key)))
    return { id: `${rows[0]}:${keys.join(',')}`, keys, rows }
  })
}

export type IssueReport = {
  /** The problems of each row */
  rows: RowIssue[][]
  duplicates: DuplicateGroup[]
}

/** The problems of each row and the duplicates among them. */
export const detectIssues = (records: MemberRecord[]): IssueReport => ({
  rows: records.map(rowIssues),
  duplicates: findDuplicates(records),
})
