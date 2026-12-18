import type { MemberCheckRow, MemberMatchReason } from '~queries/member-imports'
import type { IssueReport } from './detectIssues'

/** A problem that is settled before its row is imported */
export type ProblemKind =
  | 'invalid_email'
  | 'invalid_phone'
  | 'invalid_birth_date'
  | 'no_name'
  | 'invalid_password'
  | 'duplicate_in_file'

/**
 * The admin's answer to a row. `fixed` is set after a saved fix: the row's values carry the fix, so the plan reads
 * the problems from them and does not need it.
 */
export type Resolution = 'fixed' | 'without' | 'keep' | 'out'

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
  verdict: MemberCheckRow
  /** The problems still open on the row */
  problems: ProblemKind[]
  /** `keep` for the duplicate kept, `out` when left out, unset while unanswered */
  resolution?: 'keep' | 'out'
}

/** A row the server queues for an answer in Members, after the import */
export type QueuedRow = {
  kind: 'queued'
  row: number
  verdict: MemberCheckRow
  /** Why the server queues it */
  reason?: MemberMatchReason
  /** `out` when left out, unset when the import sends it */
  resolution?: 'out'
}

export type ReviewRow = FixRow | QueuedRow

/** A row sent to the import. `id` is the member it updates, unset for a new member and for a queued row */
export type SendRow = {
  row: number
  id?: string
}

/** A row not sent: `out` when the admin left it out, `unanswered` when a fix row still needs an answer */
export type LeftOutRow = {
  row: number
  reason: 'out' | 'unanswered'
}

/** Rows per group, the rows in review by kind, and the rows left out */
export type CheckCounts = Record<CheckGroup, number> & {
  total: number
  fix: number
  queued: number
  leftOut: number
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
  /** One verdict per row, in file order */
  verdicts: MemberCheckRow[]
  /** The admin's answers by row index */
  resolutions: Record<number, Resolution>
  /** Members the organization has before the import */
  memberTotal: number
}

const SERVER_PROBLEM: Record<'email' | 'phone' | 'birthDate', ProblemKind> = {
  email: 'invalid_email',
  phone: 'invalid_phone',
  birthDate: 'invalid_birth_date',
}

// Dropping these values lets the row import: the server blanks them, or the payload leaves them out
const WITHOUT_PROBLEMS: ProblemKind[] = ['invalid_email', 'invalid_phone', 'invalid_birth_date']

/**
 * Splits the file's rows into the check step's groups, and says what the import sends and what it leaves out.
 * A row with an open problem is a fix row and is never sent until its answer clears the problem. A duplicate
 * group is settled by the row kept, or by leaving out every row of it.
 */
export const buildCheckPlan = ({ report, verdicts, resolutions, memberTotal }: CheckPlanInput): CheckPlan => {
  const kept = new Set<number>()
  const dropped = new Set<number>()
  const duplicateRows = new Set<number>()
  for (const group of report.duplicates) {
    group.rows.forEach((row) => duplicateRows.add(row))
    const keep = group.rows.find((row) => resolutions[row] === 'keep')
    if (keep !== undefined) {
      kept.add(keep)
      group.rows.filter((row) => row !== keep).forEach((row) => dropped.add(row))
    } else if (group.rows.every((row) => resolutions[row] === 'out')) {
      group.rows.forEach((row) => dropped.add(row))
    }
  }

  const groups: CheckPlan['groups'] = { new: [], changed: [], unchanged: [], review: [] }
  const send: SendRow[] = []
  const leftOut: LeftOutRow[] = []
  const memberIds = new Set<string>()

  report.rows.forEach((issues, row) => {
    const verdict = verdicts[row]
    const resolution = resolutions[row]
    if (verdict.memberId) memberIds.add(verdict.memberId)

    const found = new Set<ProblemKind>(issues.map((issue) => issue.kind))
    verdict.invalid?.forEach((field) => found.add(SERVER_PROBLEM[field]))
    if (duplicateRows.has(row)) found.add('duplicate_in_file')

    const cleared = new Set<ProblemKind>()
    if (resolution === 'without') WITHOUT_PROBLEMS.forEach((problem) => cleared.add(problem))
    if (kept.has(row)) cleared.add('duplicate_in_file')
    const open = [...found].filter((problem) => !cleared.has(problem))

    if (open.length > 0) {
      const answer = dropped.has(row) || resolution === 'out' ? 'out' : kept.has(row) ? 'keep' : undefined
      groups.review.push({ kind: 'fix', row, verdict, problems: open, resolution: answer })
      leftOut.push({ row, reason: answer === 'out' ? 'out' : 'unanswered' })
      return
    }

    if (verdict.status === 'review') {
      const queued: QueuedRow = { kind: 'queued', row, verdict, reason: verdict.reason }
      groups.review.push(resolution === 'out' ? { ...queued, resolution: 'out' } : queued)
      if (resolution === 'out') leftOut.push({ row, reason: 'out' })
      else send.push({ row })
      return
    }

    if (verdict.status === 'new') groups.new.push({ row, verdict })
    else if (verdict.status === 'changed') groups.changed.push({ row, verdict })
    else groups.unchanged.push({ row, verdict })
    send.push({ row, id: verdict.status === 'new' ? undefined : verdict.memberId })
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
    leftOut: leftOut.length,
  }

  return {
    groups,
    counts,
    send,
    leftOut,
    notInFile: Math.max(0, memberTotal - memberIds.size),
    submit: { add: counts.new, update: counts.changed },
  }
}
