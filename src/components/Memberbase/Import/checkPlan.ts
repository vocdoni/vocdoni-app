import type { MemberCheckRow, MemberMatchReason } from '~queries/member-imports'
import type { DuplicateGroup, IssueReport } from './detectIssues'

/** A problem that is settled before its row is imported */
export type ProblemKind =
  | 'invalid_email'
  | 'invalid_phone'
  | 'invalid_birth_date'
  | 'no_name'
  | 'invalid_password'
  | 'duplicate_in_file'

/** A value the import can drop from a row, which then imports without it */
export type DroppableField = 'email' | 'phone' | 'birthDate'

/**
 * The admin's answers, kept apart so they combine: a row can be kept among its duplicates and also imported
 * without its bad email. `out` only applies to rows that need an answer or are queued.
 */
export type CheckAnswers = {
  /** The row kept of each duplicate group, by the group's `id` */
  keeps: Record<string, number>
  /** The values each row is imported without */
  without: Record<number, DroppableField[]>
  /** The rows left out */
  out: Set<number>
}

/** The groups the check step lists, as the tiles name them */
export type CheckGroup = 'new' | 'changed' | 'unchanged' | 'review'

/** A row the import sends as it is, with the server's verdict */
export type CheckRow = {
  /** Index of the row in the file */
  row: number
  verdict: MemberCheckRow
}

/** A row with problems the admin answers in the check step */
export type FixRow = {
  kind: 'fix'
  row: number
  /** Unset for a settled duplicate, which is not checked again: its kept row is judged alone */
  verdict?: MemberCheckRow
  /** The problems still open on the row */
  problems: ProblemKind[]
  /** Left out by the admin, or as a duplicate the admin did not keep */
  out: boolean
}

/** A row the server queues for an answer in Members, after the import */
export type QueuedRow = {
  kind: 'queued'
  row: number
  verdict: MemberCheckRow
  /** Why the server queues it */
  reason?: MemberMatchReason
  /** Left out by the admin: not sent, so the server does not queue it */
  out: boolean
}

export type ReviewRow = FixRow | QueuedRow

/**
 * A row sent to the import. The import re-plans each row itself, so no member id is sent. `drop` lists the values
 * to strip before sending, for a row imported without them.
 */
export type SendRow = {
  row: number
  drop?: DroppableField[]
}

/** A row not sent: `out` when the admin left it out, `unanswered` when a fix row still needs an answer */
export type LeftOutRow = {
  row: number
  reason: 'out' | 'unanswered'
}

/** Rows per group, the rows in review by kind, and the rows left out or still to answer */
export type CheckCounts = Record<CheckGroup, number> & {
  total: number
  fix: number
  queued: number
  unanswered: number
  leftOut: number
  /** Rows without a verdict yet: they are neither sent nor listed */
  pending: number
}

export type CheckPlan = {
  groups: {
    new: CheckRow[]
    changed: CheckRow[]
    unchanged: CheckRow[]
    review: ReviewRow[]
  }
  counts: CheckCounts
  /** The rows to import, in file order */
  send: SendRow[]
  /** The rows not sent, in file order */
  leftOut: LeftOutRow[]
  /**
   * The values each row without an open problem is imported without, sent or still pending. A row with an open
   * problem is a fix card instead.
   */
  dropped: Map<number, DroppableField[]>
  /** Members of the organization that the file does not name: the import does not touch them */
  notInFile: number
  /** The figures of the submit button: "Import {add} new members and update {update}" */
  submit: {
    add: number
    update: number
  }
}

export type CheckPlanInput = {
  /** The file's issues, from detectIssues on the rows as the admin left them */
  report: IssueReport
  /**
   * One verdict per row, in file order. Rows past the end of this list are pending (a chunked check or a re-check
   * still in flight).
   */
  verdicts: MemberCheckRow[]
  answers: CheckAnswers
  /** Members the organization has before the import */
  memberTotal: number
}

// The problem a value causes: dropping the value settles it
const FIELD_PROBLEM: Record<DroppableField, ProblemKind> = {
  email: 'invalid_email',
  phone: 'invalid_phone',
  birthDate: 'invalid_birth_date',
}

/**
 * The row a duplicate group keeps: the one the admin chose, or the only row not left out. Undefined while the
 * group is open, or when every row is left out.
 */
export const keptRow = (group: DuplicateGroup, answers: CheckAnswers) => {
  const chosen = group.rows.find((row) => row === answers.keeps[group.id] && !answers.out.has(row))
  if (chosen !== undefined) return chosen
  const left = group.rows.filter((row) => !answers.out.has(row))
  return left.length === 1 ? left[0] : undefined
}

/**
 * The rows a settled duplicate group drops: all of them when every row is left out, else each row but the kept one.
 * They are not sent, so the check does not judge them with the kept row.
 */
const droppedRows = (report: IssueReport, answers: CheckAnswers): Set<number> => {
  const dropped = new Set<number>()
  for (const group of report.duplicates) {
    const keep = keptRow(group, answers)
    if (keep !== undefined) group.rows.filter((row) => row !== keep).forEach((row) => dropped.add(row))
    else if (group.rows.every((row) => answers.out.has(row))) group.rows.forEach((row) => dropped.add(row))
  }
  return dropped
}

type RowProblems = {
  /** Every problem the row has, from the file, the server's verdict and its duplicates */
  found: Set<ProblemKind>
  /** The problems the answers leave open */
  open: ProblemKind[]
}

/** The problems of each row, and the ones still open once the answers clear what they settle */
const problemsByRow = (report: IssueReport, verdicts: MemberCheckRow[], answers: CheckAnswers): RowProblems[] => {
  const kept = new Set<number>()
  const duplicateRows = new Set<number>()
  for (const group of report.duplicates) {
    group.rows.forEach((row) => duplicateRows.add(row))
    const keep = keptRow(group, answers)
    if (keep !== undefined) kept.add(keep)
  }
  return report.rows.map((issues, row) => {
    const found = new Set<ProblemKind>(issues.map((issue) => issue.kind))
    verdicts[row]?.invalid?.forEach((field) => found.add(FIELD_PROBLEM[field]))
    if (duplicateRows.has(row)) found.add('duplicate_in_file')

    const cleared = new Set<ProblemKind>((answers.without[row] ?? []).map((field) => FIELD_PROBLEM[field]))
    if (kept.has(row)) cleared.add('duplicate_in_file')
    return { found, open: [...found].filter((problem) => !cleared.has(problem)) }
  })
}

/**
 * The rows the import does not send yet: a row with an open problem, and a row the admin left out that has a verdict
 * (its card needs the verdict, not the check). The check sends every other row, so a change here re-checks the file.
 */
export const unsentRows = (report: IssueReport, verdicts: MemberCheckRow[], answers: CheckAnswers): Set<number> => {
  const unsent = new Set<number>()
  problemsByRow(report, verdicts, answers).forEach(({ open }, row) => {
    if (open.length > 0 || (answers.out.has(row) && verdicts[row] !== undefined)) unsent.add(row)
  })
  return unsent
}

const sendRow = (row: number, drop: DroppableField[]): SendRow => ({
  row,
  ...(drop.length > 0 ? { drop } : {}),
})

/**
 * Splits the file's rows into the check step's groups, and says what the import sends and what it leaves out.
 * A row with an open problem is a fix row and is never sent until its answer clears the problem. A duplicate
 * group is settled by the row kept, or by leaving out every row of it.
 */
export const buildCheckPlan = ({ report, verdicts, answers, memberTotal }: CheckPlanInput): CheckPlan => {
  const problems = problemsByRow(report, verdicts, answers)
  const settledCopies = droppedRows(report, answers)

  const groups: CheckPlan['groups'] = { new: [], changed: [], unchanged: [], review: [] }
  const send: SendRow[] = []
  const leftOut: LeftOutRow[] = []
  const dropped = new Map<number, DroppableField[]>()
  const memberIds = new Set<string>()
  let pending = 0

  report.rows.forEach((_, row) => {
    const verdict = verdicts[row]
    const { found, open } = problems[row]
    if (verdict?.memberId) memberIds.add(verdict.memberId)

    const out = answers.out.has(row) || settledCopies.has(row)
    const without = answers.without[row] ?? []

    if (open.length > 0) {
      groups.review.push({ kind: 'fix', row, verdict, problems: open, out })
      leftOut.push({ row, reason: out ? 'out' : 'unanswered' })
      return
    }
    // Left out stays out, as unsentRows counts it, unless its verdict queues it for review: only that row keeps a card
    if (answers.out.has(row) && verdict?.status !== 'review') {
      leftOut.push({ row, reason: 'out' })
      return
    }

    const drop = without.filter((field) => found.has(FIELD_PROBLEM[field]))
    if (drop.length > 0) dropped.set(row, drop)
    if (!verdict) {
      pending += 1
      return
    }

    if (verdict.status === 'review') {
      // A duplicateInFile review may be stale once its duplicate is kept: the caller re-checks after a keep
      groups.review.push({ kind: 'queued', row, verdict, reason: verdict.reason, out })
      if (out) leftOut.push({ row, reason: 'out' })
      else send.push(sendRow(row, drop))
      return
    }

    if (verdict.status === 'new') groups.new.push({ row, verdict })
    // A row that only gains labels comes back unchanged, never changed: the server leaves the status to the fields
    else if (verdict.status === 'changed' && verdict.changes?.length) groups.changed.push({ row, verdict })
    else groups.unchanged.push({ row, verdict })
    send.push(sendRow(row, drop))
  })

  const fix = groups.review.filter((review) => review.kind === 'fix').length
  const counts: CheckCounts = {
    total: report.rows.length,
    new: groups.new.length,
    changed: groups.changed.length,
    unchanged: groups.unchanged.length,
    review: groups.review.length,
    fix,
    queued: groups.review.length - fix,
    unanswered: leftOut.filter((row) => row.reason === 'unanswered').length,
    leftOut: leftOut.length,
    pending,
  }

  return {
    groups,
    counts,
    send,
    leftOut,
    dropped,
    notInFile: Math.max(0, memberTotal - memberIds.size),
    submit: { add: counts.new, update: counts.changed },
  }
}
