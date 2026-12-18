import { type DateOrder, normaliseDate } from '~components/Spreadsheet/readTable'
import type { Table } from '~components/Spreadsheet/readTable'
import { MEMBER_FIELD_IDS, type MemberFieldId } from '../fields'
import type { ColumnTarget } from './autoMatch'
import { cleanPhone, type DuplicateGroup, isValidEmail, isValidPhone, type MemberRecord } from './detectIssues'
import { type NameOrder, splitFullName } from './columns'
import type { SendRow } from './checkPlan'

// The backend stores `other` as is (T9 will limit it), so the app keeps it small and safe for Mongo
export const MAX_EXTRA_COLUMNS = 20
const MAX_EXTRA_KEY_LENGTH = 64
const MAX_EXTRA_VALUE_LENGTH = 500

/** Fixes the admin made in the check step: row index → field → value */
export type RowEdits = Record<number, MemberRecord>

/**
 * A column header as a key of `other`: trimmed, without dots (Mongo reads them as paths) or a leading
 * `$` (operators), at most 64 characters. `fallback` names a header with nothing left.
 */
export const sanitiseExtraKey = (header: string, fallback: string) => {
  const key = header
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\./g, ' ')
    .replace(/^[\s$]+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_EXTRA_KEY_LENGTH)
    .trim()
  return key || fallback
}

/** The `other` key of each kept column, unique even when two headers clean up the same. */
export const extraKeys = (header: string[], targets: ColumnTarget[]) => {
  const keys = new Map<number, string>()
  const used = new Set<string>()
  targets.forEach((target, index) => {
    if (target !== 'extra') return
    const base = sanitiseExtraKey(header[index], `column_${index + 1}`)
    let key = base
    for (let n = 2; used.has(key); n++) key = `${base.slice(0, MAX_EXTRA_KEY_LENGTH - 4)} (${n})`
    used.add(key)
    keys.set(index, key)
  })
  return keys
}

/** Each row as member fields, from the matched columns (a full name split in two) and the admin's fixes. */
export const toRecords = (
  table: Table,
  targets: ColumnTarget[],
  edits: RowEdits = {},
  nameOrder: NameOrder = 'name-first'
): MemberRecord[] =>
  table.rows.map((row, index) => {
    const record: MemberRecord = {}
    targets.forEach((target, column) => {
      if (target === 'fullName' && row[column]) {
        const { name, surname } = splitFullName(row[column], nameOrder)
        if (name) record.name = name
        if (surname) record.surname = surname
      } else if ((MEMBER_FIELD_IDS as readonly string[]).includes(target) && row[column])
        record[target as MemberFieldId] = row[column]
    })
    return { ...record, ...edits[index] }
  })

/** A contact filled in but not valid: left out of the member, and reported as a failure */
export type DroppedContact = { row: number; reason: 'email' | 'phone' }

export type MembersPayload = {
  members: (Record<string, unknown> & { password?: string })[]
  /** The table row each member came from: job errors name members by their position */
  sourceRows: number[]
  /** Birth dates turned from day-first into YYYY-MM-DD */
  europeanDates: number
  /** Invalid emails and mobiles left out before sending: the backend never sees them */
  dropped: DroppedContact[]
}

/**
 * The members to send: only matched fields, without the values the review found wrong, birth dates
 * as YYYY-MM-DD (read in `dateOrder`), and the kept columns as `other`.
 */
export const buildMembersPayload = (
  table: Table,
  targets: ColumnTarget[],
  records: MemberRecord[],
  rows: number[],
  dateOrder: DateOrder = 'dmy'
): MembersPayload => {
  const keys = extraKeys(table.header, targets)
  let europeanDates = 0
  const dropped: DroppedContact[] = []
  const members = rows.map((index) => {
    const { email, phone, birthDate, ...rest } = records[index]
    const member: Record<string, unknown> & { password?: string } = { ...rest }
    if (isValidEmail(email)) member.email = email!.trim()
    else if (email?.trim()) dropped.push({ row: index, reason: 'email' })
    if (isValidPhone(phone)) member.phone = cleanPhone(phone!)
    else if (phone?.trim()) dropped.push({ row: index, reason: 'phone' })
    if (birthDate) {
      const date = normaliseDate(birthDate, undefined, dateOrder)
      if (date?.dayFirst) europeanDates++
      member.birthDate = date?.date ?? birthDate
    }
    if (keys.size) {
      member.other = Object.fromEntries(
        [...keys].map(([column, key]) => [key, (table.rows[index][column] ?? '').slice(0, MAX_EXTRA_VALUE_LENGTH)])
      )
    }
    return member
  })
  return { members, sourceRows: rows, europeanDates, dropped }
}

/** The check reads no passwords: they are stored hashed, so the import's own figures settle them */
export const withoutPasswords = (members: MembersPayload['members']) =>
  members.map((member) => Object.fromEntries(Object.entries(member).filter(([key]) => key !== 'password')))

/** Each member's own label ids, by the row it came from; a row with none is left as it is */
export const withRowLabels = <M extends object>(
  members: M[],
  rows: number[],
  labelsByRow: Record<number, string[]>
): M[] =>
  members.map((member, index) => {
    const labels = labelsByRow[rows[index]]
    return labels?.length ? { ...member, labels } : member
  })

/** The members to import: each row's `id` set, and the values it is imported without taken out */
export const sendMembers = (members: MembersPayload['members'], sends: SendRow[]) =>
  members.map((member, index) => {
    const { id, drop = [] } = sends[index]
    const sent = Object.fromEntries(Object.entries(member).filter(([key]) => !drop.some((field) => field === key)))
    return id ? { ...sent, id } : sent
  })
