import type { MemberCheckRow } from '~queries/member-imports'
import type { MemberLabel } from '~src/queries/labels'
import {
  comparableName,
  type LabelNameError,
  labelNameError,
  normalizeLabelName,
} from '~components/Memberbase/labelName'

/** Labels go to the new members only ("new"), or to every member the import sends ("all") */
export type LabelScope = 'new' | 'all'

/** The labels box's choice: existing labels ticked, a new one typed (null while "A new one" is not ticked) */
export type LabelChoice = {
  labelIds: string[]
  newName: string | null
  scope: LabelScope
}

/** A label by its id, or by the name of a label the import creates first */
export type LabelRef = { id: string } | { name: string }

/** A labels column: its value per row, in file order ('' when blank), and the values the admin ticked */
export type LabelColumn = {
  values: string[]
  picked: string[]
}

export type LabelPlanInput = {
  labels: MemberLabel[]
  max: number
  /** The file rows the import sends, in file order: checkPlan's `send`. Left-out and unanswered rows are not in it */
  rows: number[]
  /** One verdict per row of the file, indexed by row */
  verdicts: MemberCheckRow[]
  choice: LabelChoice
  column?: LabelColumn
}

export type LabelCount = {
  label: LabelRef
  members: number
}

export type LabelPlan = {
  /** Names of the labels to create, in the order they were typed or first seen */
  create: string[]
  /** The scope in effect: "new" when every sent member is new, "all" when none is */
  scope: LabelScope
  /** The box's labels, whatever the scope */
  chosen: LabelRef[]
  /** How many members get each box label, in `chosen` order */
  chosenCounts: LabelCount[]
  /** The box's labels on the request for every row, from scope "all" */
  labels: LabelRef[]
  /** Labels per row, for the rows that get any of their own */
  rows: { row: number; labels: LabelRef[] }[]
  /** How many members get each label. Existing labels leave out the members who already have them */
  counts: LabelCount[]
  /** Members the box's choice reaches: the new members for scope "new", every sent member for "all" */
  reached: number
  /** The rows that gain at least one label (the box's or the column's), in file order */
  labelledRows: number[]
  members: { total: number; new: number }
  /** Labels the organization can still create, before the import's own new labels */
  free: number
  /** Free labels left for the box's own new name: `free` less the new labels the column creates */
  freeForBox: number
  noRoom: boolean
  /** New names refused by the label name rules; they are neither created nor sent */
  invalid: string[]
}

export type ColumnValueState = 'existing' | 'new' | 'no_room' | 'invalid'

export type ColumnValue = {
  /** The value as the file spells it first */
  value: string
  members: number
  state: ColumnValueState
  /** The name of the existing label the value is */
  existing?: string
  error?: LabelNameError
}

export type ColumnLabelValues = {
  /** The most common values, eight at most */
  values: ColumnValue[]
  /** Distinct values past the eight shown */
  more: number
  /** Labels still free for a value not ticked yet */
  remaining: number
}

const MAX_COLUMN_VALUES = 8

const refKey = (ref: LabelRef): string => ('id' in ref ? `id:${ref.id}` : `name:${ref.name}`)

/**
 * Reads the label names of a labels cell. A cell equal to an existing label is one name, and so is each semicolon
 * part that is one, so "Board, Volunteers" stays whole; the other parts split on commas. Names are trimmed and deduped.
 * Memoised per cell, as a plan reads each cell more than once.
 */
const labelNamesReader = (labels: MemberLabel[]) => {
  const existing = new Set(labels.map((label) => comparableName(label.name)))
  const memo = new Map<string, string[]>()
  return (cell: string): string[] => {
    const cached = memo.get(cell)
    if (cached) return cached
    // A name that passes the name rules alone is a duplicate when its comparable form is taken
    const isExisting = (name: string): boolean =>
      existing.has(comparableName(name)) && labelNameError(name, []) === null
    const whole = normalizeLabelName(cell)
    const parts = isExisting(whole)
      ? [whole]
      : whole.split(';').flatMap((segment) => {
          const name = normalizeLabelName(segment)
          return isExisting(name) ? [name] : name.split(',')
        })
    const names = new Map<string, string>()
    for (const part of parts) {
      const name = normalizeLabelName(part)
      if (name && !names.has(comparableName(name))) names.set(comparableName(name), name)
    }
    const result = Array.from(names.values())
    memo.set(cell, result)
    return result
  }
}

/** The box's new name error. A name equal to an existing label counts too: the admin ticks that label instead. */
export const labelChoiceError = (choice: LabelChoice, labels: MemberLabel[]): LabelNameError | null =>
  choice.newName === null ? null : labelNameError(choice.newName, labels)

// Resolves typed names to existing labels or to new ones, with the same comparison the backend uses
const labelResolver = (labels: MemberLabel[]) => {
  const create: string[] = []
  // The names to create, by their comparable form: a lookup is a map read, not a scan of every name so far
  const createdByKey = new Map<string, string>()
  const invalid: string[] = []
  const seen = new Map<string, LabelRef | undefined>()

  const lookup = (name: string): LabelRef | undefined => {
    const existing = labels.find((label) => labelNameError(name, [label]) === 'duplicate')
    if (existing) return { id: existing.id }
    const created = createdByKey.get(comparableName(name))
    if (created !== undefined) return { name: created }
    if (labelNameError(name, [])) {
      if (!invalid.includes(name)) invalid.push(name)
      return undefined
    }
    create.push(name)
    createdByKey.set(comparableName(name), name)
    return { name }
  }

  // Undefined for a blank or an invalid name
  const resolve = (raw: string): LabelRef | undefined => {
    const name = normalizeLabelName(raw)
    if (!name) return undefined
    if (!seen.has(name)) seen.set(name, lookup(name))
    return seen.get(name)
  }

  return { resolve, create, invalid }
}

const uniqueRefs = (refs: LabelRef[]): LabelRef[] => {
  const keys = new Set<string>()
  return refs.filter((ref) => {
    const key = refKey(ref)
    if (keys.has(key)) return false
    keys.add(key)
    return true
  })
}

/**
 * Plans the labels of an import: the labels to create, and which sent members get which label. A label a matched
 * member already has, as the check's `newLabels` says, is not counted for that member. Queued rows are sent with
 * their column labels but are not counted: the server keeps them for review and applies the labels once resolved.
 */
export const buildLabelPlan = ({ labels, max, rows, verdicts, choice, column }: LabelPlanInput): LabelPlan => {
  const resolver = labelResolver(labels)
  const cellLabelNames = labelNamesReader(labels)
  // The new name goes first, so a column value of the same name shares its slot
  const typed = choice.newName === null ? undefined : resolver.resolve(choice.newName)
  const chosen = uniqueRefs([...choice.labelIds.map((id) => ({ id })), ...(typed ? [typed] : [])])

  // A picked value is matched by its name, not resolved, so an unpicked value never creates a label
  const pickedKeys = new Set((column?.picked ?? []).map(comparableName).filter(Boolean))
  const isPicked = (name: string): boolean => pickedKeys.has(comparableName(name))
  const cellOf = (row: number): string => column?.values[row] ?? ''

  // A picked value is resolved only when a sent row carries it, so an unused one creates no label
  const carried = new Set<string>()
  for (const row of rows) {
    for (const name of cellLabelNames(cellOf(row))) if (isPicked(name)) carried.add(comparableName(name))
  }
  // Resolved in pick order, so the names of the picked values are created in the order they were picked
  column?.picked.forEach((value) => {
    if (carried.has(comparableName(value))) resolver.resolve(value)
  })

  const queued = (row: number) => verdicts[row]?.status === 'review'
  const considered = rows.filter((row) => !queued(row))
  const newCount = considered.filter((row) => verdicts[row]?.status === 'new').length
  // With nothing sent the choice stands; otherwise scope "all" and "new" mean the same when all or none are new
  const scope: LabelScope =
    considered.length === 0
      ? choice.scope
      : newCount === considered.length
        ? 'new'
        : newCount === 0
          ? 'all'
          : choice.scope

  const resolveDefined = (raw: string): LabelRef[] => {
    const ref = resolver.resolve(raw)
    return ref ? [ref] : []
  }

  const counts = new Map<string, LabelCount>()
  chosen.forEach((ref) => counts.set(refKey(ref), { label: ref, members: 0 }))
  const planRows: LabelPlan['rows'] = []
  let reached = 0
  const labelled: number[] = []

  for (const row of rows) {
    const verdict = verdicts[row]
    if (queued(row)) {
      // Sent so the server keeps the row's own labels for review, but never counted
      const own = uniqueRefs(
        cellLabelNames(cellOf(row))
          .filter(isPicked)
          .flatMap((name) => resolveDefined(name))
      )
      if (own.length > 0) planRows.push({ row, labels: own })
      continue
    }
    const isNew = verdict?.status === 'new'
    const reachedByBox = scope === 'all' || isNew
    if (reachedByBox) reached++

    const columnRefs = cellLabelNames(cellOf(row))
      .filter(isPicked)
      .map((name) => resolver.resolve(name))
    const defined = (refs: (LabelRef | undefined)[]) => refs.filter((ref): ref is LabelRef => ref !== undefined)
    const ownRefs = uniqueRefs(defined([...(scope === 'new' && isNew ? chosen : []), ...columnRefs]))
    if (ownRefs.length > 0) planRows.push({ row, labels: ownRefs })

    // A matched member sends only what it lacks, so a missing newLabels means it has them all
    const gained = verdict?.memberId !== undefined ? (verdict.newLabels ?? []) : verdict?.newLabels
    let gains = false
    for (const ref of uniqueRefs(defined([...(reachedByBox ? chosen : []), ...columnRefs]))) {
      if ('id' in ref && gained && !gained.includes(ref.id)) continue
      const key = refKey(ref)
      const count = counts.get(key) ?? { label: ref, members: 0 }
      count.members++
      counts.set(key, count)
      gains = true
    }
    if (gains) labelled.push(row)
  }

  const sent = considered.length
  const free = Math.max(0, max - labels.length)
  const createdNames = resolver.create
  const columnCreated = createdNames.length - (typed && 'name' in typed ? 1 : 0)
  return {
    create: createdNames,
    scope,
    chosen,
    chosenCounts: chosen.map((ref) => counts.get(refKey(ref)) ?? { label: ref, members: 0 }),
    labels: scope === 'all' ? chosen : [],
    rows: planRows,
    counts: Array.from(counts.values()),
    reached,
    labelledRows: labelled,
    members: { total: sent, new: newCount },
    free,
    freeForBox: Math.max(0, free - columnCreated),
    noRoom: createdNames.length > free,
    invalid: resolver.invalid,
  }
}

/** Turns the plan's names into ids, once the new labels are created. Throws for a name that was not created. */
export const resolveLabelRefs = (plan: LabelPlan, createdIdsByName: Record<string, string>) => {
  const toId = (ref: LabelRef): string => {
    if ('id' in ref) return ref.id
    const id = createdIdsByName[ref.name]
    if (id === undefined) throw new Error(`No id for the label "${ref.name}" that was not created`)
    return id
  }
  return {
    labels: plan.labels.map(toId),
    rows: plan.rows.map(({ row, labels }) => ({ row, labels: labels.map(toId) })),
  }
}

/**
 * The most common values of a labels column. A value can be ticked when it is ticked already, an existing label, or
 * there is room left: the free slots less the box's new label and the new values already ticked.
 */
export const columnLabelValues = (
  labels: MemberLabel[],
  max: number,
  values: string[],
  newName: string | null,
  picked: string[]
): ColumnLabelValues => {
  const resolver = labelResolver(labels)
  const cellLabelNames = labelNamesReader(labels)
  const typed = newName === null ? undefined : resolver.resolve(newName)
  const boxKeys = new Set(typed ? [refKey(typed)] : [])
  const pickedKeys = new Set(
    picked
      .map((value) => resolver.resolve(value))
      .filter((ref): ref is LabelRef => ref !== undefined)
      .map(refKey)
  )

  type Group = { value: string; members: number; ref?: LabelRef; error?: LabelNameError; key: string }
  const groups = new Map<string, Group>()
  for (const cell of values) {
    for (const value of cellLabelNames(cell)) {
      const ref = resolver.resolve(value)
      const key = ref ? refKey(ref) : `invalid:${value}`
      const group = groups.get(key) ?? {
        key,
        value,
        members: 0,
        ref,
        error: ref ? undefined : (labelNameError(value, []) ?? undefined),
      }
      group.members++
      groups.set(key, group)
    }
  }
  const sorted = Array.from(groups.values()).sort((a, b) => b.members - a.members)

  // A new label takes a slot, except the box's own new label, which is counted once already
  const boxNew = typed && 'name' in typed ? 1 : 0
  const tickedNew = sorted.filter(
    (group) => group.ref && 'name' in group.ref && pickedKeys.has(group.key) && !boxKeys.has(group.key)
  ).length
  const remaining = Math.max(0, Math.max(0, max - labels.length) - boxNew - tickedNew)

  const shown = sorted.slice(0, MAX_COLUMN_VALUES).map(({ key, value, members, ref, error }): ColumnValue => {
    if (error) return { value, members, state: 'invalid', error }
    if (!ref) return { value, members, state: 'invalid' }
    if ('id' in ref) {
      const existing = labels.find((label) => label.id === ref.id)
      return { value, members, state: 'existing', existing: existing?.name }
    }
    if (boxKeys.has(key) || pickedKeys.has(key) || remaining > 0) return { value, members, state: 'new' }
    return { value, members, state: 'no_room' }
  })

  return { values: shown, more: sorted.length - shown.length, remaining }
}
