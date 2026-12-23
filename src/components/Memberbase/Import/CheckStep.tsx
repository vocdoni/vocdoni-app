import { Box, Button, Card, Flex, Grid, Icon, RadioCard, Stack, Stat, Text } from '@chakra-ui/react'
import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { PrevNextPagination } from '~components/Pagination/PrevNextPagination'
import type { Table as FileTable } from '~components/Spreadsheet/readTable'
import { EmptyState } from '~components/ui/EmptyState'
import { ListStateAlert } from '~components/ui/ListStateAlert'
import { ListLoader } from '~components/ui/Loader'
import { SectionHeader } from '~components/ui/SectionHeader'
import { BackIcon, CheckIcon, DownloadFileIcon, InfoIcon, ShieldCheckIcon, WarningIcon } from '~theme/icons'
import { csvDialect, downloadTextFile, toCsv } from '~utils/csv'
import { type MemberFieldId } from '../fields'
import type { ColumnTarget } from './autoMatch'
import {
  type CheckAnswers,
  type CheckCounts,
  type CheckGroup,
  type CheckPlan,
  type DroppableField,
  type ReviewRow,
  keptRow,
} from './checkPlan'
import { ChangedMembers, NewMembers } from './CheckMembers'
import {
  type Answer,
  AnsweredCard,
  CheckReviewCard,
  DuplicateCard,
  useCheckTexts,
  useFieldLabel,
} from './CheckReviewCard'
import type { DuplicateGroup, IssueReport, MemberRecord } from './detectIssues'
import { type FailedRow, type JobError, failedRowsSheet } from './failedRows'

/** Rows per page of the list */
const PAGE = 25

export type CheckStepProps = {
  /** The file as the admin imports it: its header and rows */
  table: FileTable
  /** What each column of the file is matched to, for the download */
  targets: ColumnTarget[]
  /** The file's rows as member fields */
  records: MemberRecord[]
  report: IssueReport
  /** The groups, from `buildCheckPlan` on the latest verdicts and answers */
  plan: CheckPlan
  answers: CheckAnswers
  /** A member number, email or national ID column exists, so rows can be matched to members */
  hasKey: boolean
  /** A phone or password column exists: the check does not compare them */
  hasUncompared: boolean
  /** The dry run is in flight: the tiles and lists wait for it */
  checking: boolean
  checkError: unknown
  onRetry: () => void
  /** Keeps a row of a duplicate group; a `null` row reopens the group */
  onKeep: (groupId: string, row: number | null) => void
  /** Imports a row without a value, or takes that back with `without` false */
  onWithout: (row: number, field: DroppableField, without: boolean) => void
  onOut: (row: number, out: boolean) => void
  onFix: (row: number, field: MemberFieldId, value: string) => void
  onBack: () => void
  onCancel: () => void
  onSubmit: () => void
  submitting: boolean
  /** The labels box, under the list: the labels of the members the import sends */
  labelsBox?: ReactNode
  /** The labels cannot be created as chosen: the import waits until they can (the box says why) */
  labelsBlocked?: boolean
  /** Unchanged members the import labels: they are sent with no other change */
  labelled?: number
  /** Unchanged members with a mobile or a password: the check cannot compare them, so the import sends them */
  uncomparedUnchanged?: number
  /** A quiet re-check runs for the labels: the verdicts stay, the import waits for them */
  refreshing?: boolean
  /** The file is checked in parts: a member repeated far apart in it can be missed by a part */
  inParts?: boolean
}

/** The group the list opens on: the rows to answer first, then the changes */
const defaultGroup = ({ review, changed }: CheckCounts): CheckGroup => {
  if (review > 0) return 'review'
  return changed > 0 ? 'changed' : 'new'
}

const RULE_ICON = { safe: ShieldCheckIcon, info: InfoIcon, warn: WarningIcon }
const RULE_COLOR = { safe: 'fg.success', info: 'fg.muted', warn: 'fg.warning' } as const

type Rule = { key: string; tone: keyof typeof RULE_ICON; text: string }

/** A list entry of the review group: one row's card, or a file duplicate's card */
type ReviewEntry =
  | { kind: 'row'; row: number; item?: ReviewRow; answer?: Answer }
  | { kind: 'group'; group: DuplicateGroup; placedAt: number }

/** The check step: what the file does to the members, the group's rows, and the import's button */
export const CheckStep = ({
  table,
  targets,
  records,
  report,
  plan,
  answers,
  hasKey,
  hasUncompared,
  checking,
  checkError,
  onRetry,
  onKeep,
  onWithout,
  onOut,
  onFix,
  onBack,
  onCancel,
  onSubmit,
  submitting,
  labelsBox,
  labelsBlocked = false,
  labelled = 0,
  uncomparedUnchanged = 0,
  refreshing = false,
  inParts = false,
}: CheckStepProps) => {
  const { t, i18n } = useTranslation()
  const format = (value: number) => value.toLocaleString(i18n.resolvedLanguage)
  const labelOf = useFieldLabel()
  const texts = useCheckTexts()
  const nothingId = useId()
  const labelsId = useId()
  const { counts } = plan

  const [picked, setPicked] = useState<CheckGroup | null>(null)
  const [pageIndex, setPageIndex] = useState(0)
  // Rows answered here, and what was said about the last answer: both start afresh with each group
  const [answered, setAnswered] = useState<Map<number, Answer>>(new Map())
  // `done` is a change made; `info` is a row put back or left as it is
  const [status, setStatus] = useState<{ text: string; tone: 'done' | 'info' } | null>(null)
  const group = picked ?? defaultGroup(counts)
  const listRef = useRef<HTMLDivElement>(null)
  // Set when Enter moves to the next page, so the first fix there is focused after it renders
  const focusFirstFix = useRef(false)

  useEffect(() => {
    if (!focusFirstFix.current) return
    focusFirstFix.current = false
    const first = listRef.current?.querySelector<HTMLInputElement>('input[data-fix]')
    first?.focus()
    first?.select()
  })

  const byRow = new Map(plan.groups.review.map((item) => [item.row, item]))
  // A row imported without values keeps its answer after it leaves review, so the answer survives a tile switch
  const droppedByRow = new Map(
    plan.send.filter((send) => send.drop?.length).map((send) => [send.row, send.drop!] as const)
  )
  const groupOf = (row: number) => report.duplicates.find((duplicate) => duplicate.rows.includes(row))
  const rowNumber = (row: number) => table.rowNumbers[row]

  // The review list: a card per row, one card per file duplicate, and the rows answered here that left review
  const reviewEntries = (): ReviewEntry[] => {
    const shownGroups = new Set(
      report.duplicates
        .filter((duplicate) => duplicate.rows.some((row) => byRow.has(row)))
        .map((duplicate) => duplicate.id)
    )
    const rows = [...new Set([...byRow.keys(), ...answered.keys(), ...droppedByRow.keys()])].sort((a, b) => a - b)
    const entries: ReviewEntry[] = []
    const emitted = new Set<string>()
    for (const row of rows) {
      const duplicate = groupOf(row)
      const item = byRow.get(row)
      if (duplicate && shownGroups.has(duplicate.id)) {
        if (!emitted.has(duplicate.id)) {
          emitted.add(duplicate.id)
          entries.push({ kind: 'group', group: duplicate, placedAt: row })
        }
        // The group's card holds a duplicate's own problem; the row keeps a card only for its other problems
        if (item?.kind === 'fix') {
          const rest = item.problems.filter((problem) => problem !== 'duplicate_in_file')
          if (rest.length > 0) entries.push({ kind: 'row', row, item: { ...item, problems: rest } })
          continue
        }
      }
      if (item) entries.push({ kind: 'row', row, item })
      else if (droppedByRow.has(row))
        entries.push({ kind: 'row', row, answer: { kind: 'without', fields: droppedByRow.get(row)! } })
      else if (answered.has(row)) entries.push({ kind: 'row', row, answer: answered.get(row) })
    }
    return entries
  }
  const reviewList = group === 'review' ? reviewEntries() : []

  const total = group === 'review' ? reviewList.length : counts[group]
  const pages = Math.max(1, Math.ceil(total / PAGE))
  const page = Math.min(pageIndex, pages - 1)
  const from = page * PAGE
  const reviewPage = reviewList.slice(from, from + PAGE)
  const memberPage = group === 'review' ? [] : plan.groups[group].slice(from, from + PAGE)

  const pick = (next: CheckGroup) => {
    setPicked(next)
    // The group already shown keeps its answers: picking it again is no new list
    if (next === group) return
    setPageIndex(0)
    setAnswered(new Map())
    setStatus(null)
  }

  // An answer pins the group it was given in: the list stays put while its last row leaves it
  const answer = (row: number, next: Answer | null) => {
    setPicked(group)
    setAnswered((previous) => {
      const updated = new Map(previous)
      if (next) updated.set(row, next)
      else updated.delete(row)
      return updated
    })
  }

  // Moves focus to the next card, once the answer has taken the current one out of the list's order
  const focusCardAfter = (row: number) => {
    const cards = [...(listRef.current?.querySelectorAll<HTMLElement>('[data-row]') ?? [])]
    const next = cards.find((card) => Number(card.dataset.row) > row)
    const control = next?.querySelector<HTMLElement>('input, button')
    ;(control ?? listRef.current)?.focus()
  }

  // Enter, or Save, moves to the next value in the list: the row's next problem, then the next card, then the next page
  const focusNext = (row: number, field: MemberFieldId) => {
    const fixes = [...(listRef.current?.querySelectorAll<HTMLInputElement>('input[data-fix]') ?? [])]
    const index = fixes.findIndex((input) => input.dataset.fix === `${row}:${field}`)
    const next = fixes[index + 1]
    if (next) {
      next.focus()
      next.select()
    } else if (page < pages - 1) {
      focusFirstFix.current = true
      setPageIndex(page + 1)
    } else {
      focusCardAfter(row)
    }
  }

  const fixRow = (row: number, field: MemberFieldId, value: string) => {
    onFix(row, field, value)
    answer(row, { kind: 'fixed' })
    setStatus({
      text: t('members.import.check.status_fixed', {
        row: rowNumber(row),
        defaultValue: 'Row {{row}} fixed. It is checked again.',
      }),
      tone: 'done',
    })
  }

  const withoutLine = (row: number, field: DroppableField): string => {
    const lines: Record<DroppableField, string> = {
      email: t('members.import.check.status_without_email', {
        row: rowNumber(row),
        defaultValue: 'Row {{row}} will be imported without its email.',
      }),
      phone: t('members.import.check.status_without_phone', {
        row: rowNumber(row),
        defaultValue: 'Row {{row}} will be imported without its mobile.',
      }),
      birthDate: t('members.import.check.status_without_birth_date', {
        row: rowNumber(row),
        defaultValue: 'Row {{row}} will be imported without its birth date.',
      }),
    }
    return lines[field]
  }

  // The answer is kept by the parent and read back through the plan, so nothing is stored here
  const withoutRow = (row: number, field: DroppableField, without: boolean) => {
    onWithout(row, field, without)
    setPicked(group)
    if (without) {
      setStatus({ text: withoutLine(row, field), tone: 'done' })
      focusCardAfter(row)
      return
    }
    setStatus({
      text: t('members.import.check.status_checked', {
        row: rowNumber(row),
        defaultValue: 'Row {{row}} is checked again.',
      }),
      tone: 'info',
    })
  }

  const outRow = (row: number, out: boolean) => {
    onOut(row, out)
    setStatus({
      text: out
        ? t('members.import.check.status_out', {
            row: rowNumber(row),
            defaultValue: 'Row {{row}} will not be imported.',
          })
        : t('members.import.check.status_checked', {
            row: rowNumber(row),
            defaultValue: 'Row {{row}} is checked again.',
          }),
      tone: 'info',
    })
    focusCardAfter(row)
  }

  const keepRow = (groupId: string, row: number | null) => {
    onKeep(groupId, row)
    setStatus(
      row === null
        ? {
            text: t('members.import.check.status_reopened', { defaultValue: 'The group is open again.' }),
            tone: 'info',
          }
        : {
            text: t('members.import.check.status_kept', {
              row: rowNumber(row),
              defaultValue: 'Row {{row}} is kept. The other rows of its group are not imported.',
            }),
            tone: 'done',
          }
    )
    if (row !== null) focusCardAfter(row)
  }

  // A row whose duplicate group keeps another row is put back by reopening the group
  const restore = (row: number) => {
    const duplicate = groupOf(row)
    if (duplicate && answers.keeps[duplicate.id] !== undefined && !answers.out.has(row)) keepRow(duplicate.id, null)
    else outRow(row, false)
  }

  const download = () => {
    const reasonOf = (message: string): JobError => ({ line: null, lineEnd: null, reason: 'other', message })
    const failed: FailedRow[] = plan.groups.review.map((item) => ({
      tableRow: item.row,
      rowNumber: rowNumber(item.row),
      reasons:
        item.kind === 'fix'
          ? item.problems.map((problem) => reasonOf(texts.problem[problem]))
          : [reasonOf(item.reason ? texts.reason[item.reason] : texts.reasonUnknown)],
    }))
    const sheet = failedRowsSheet(table, targets, records, failed, texts.problemHeader, (error) => error.message)
    downloadTextFile('members-import-check.csv', toCsv(sheet, csvDialect(i18n.language)), 'text/csv;charset=utf-8')
  }

  const groupCopy: Record<CheckGroup, { title: string; description: string; empty: string }> = {
    new: {
      title: t('members.import.check.group_new_title', { defaultValue: 'New members' }),
      description: t('members.import.check.group_new_description', { defaultValue: 'They are added to your list.' }),
      empty: t('members.import.check.empty_new', { defaultValue: 'No new members.' }),
    },
    changed: {
      title: t('members.import.check.group_changed_title', { defaultValue: 'Members that change' }),
      description: t('members.import.check.group_changed_description', {
        defaultValue: 'The value you have is struck through, the file’s value is beside it.',
      }),
      empty: t('members.import.check.empty_changed', { defaultValue: 'No member changes.' }),
    },
    unchanged: {
      title: t('members.import.check.group_same_title', { defaultValue: 'Already the same' }),
      description: t('members.import.check.group_same_description', { defaultValue: 'They are not saved again.' }),
      empty: t('members.import.check.empty_same', { defaultValue: 'No member is already the same.' }),
    },
    review: {
      title: t('members.import.check.group_review_title', { defaultValue: 'To review' }),
      description: t('members.import.check.group_review_description', {
        defaultValue: 'Fix a row here, or don’t import it. Rows for Members are answered after the import.',
      }),
      empty: t('members.import.check.empty_review', { defaultValue: 'Nothing to review.' }),
    },
  }

  const tiles: { group: CheckGroup; label: string; sub: string; count: number }[] = [
    {
      group: 'new',
      label: t('members.import.check.tile_new', { defaultValue: 'New' }),
      sub: t('members.import.check.tile_new_sub', { defaultValue: 'Added to your list.' }),
      count: counts.new,
    },
    {
      group: 'changed',
      label: t('members.import.check.tile_changed', { defaultValue: 'Changing' }),
      sub: t('members.import.check.tile_changed_sub', { defaultValue: 'In your list. Some details change.' }),
      count: counts.changed,
    },
    {
      group: 'unchanged',
      label: t('members.import.check.tile_same', { defaultValue: 'Same' }),
      sub: t('members.import.check.tile_same_sub', { defaultValue: 'In your list, the same. Not saved again.' }),
      count: counts.unchanged,
    },
    {
      group: 'review',
      label: t('members.import.check.tile_review', { defaultValue: 'To review' }),
      sub: [
        t('members.import.check.tile_review_fix', {
          count: counts.unanswered,
          formattedCount: format(counts.unanswered),
          defaultValue_one: '{{formattedCount}} to fix here',
          defaultValue_other: '{{formattedCount}} to fix here',
        }),
        t('members.import.check.tile_review_later', {
          count: counts.queued,
          formattedCount: format(counts.queued),
          defaultValue_one: '{{formattedCount}} kept in Members for later',
          defaultValue_other: '{{formattedCount}} kept in Members for later',
        }),
      ].join(' · '),
      count: counts.review,
    },
  ]

  // Rows still waiting for their verdict are left out of the sentence: the figures are the decided ones
  const decided = counts.total - counts.pending
  const strongFigure = <Text as='strong' textStyle='body-strong' color='fg' />
  // Literal keys, so the extractor keeps them; each part's plural label is picked here, its figure is set by <strong>
  const summaryParts = [
    {
      count: counts.new,
      label: t('members.import.check.summary_new', {
        count: counts.new,
        defaultValue_one: 'new member',
        defaultValue_other: 'new members',
      }),
    },
    {
      count: counts.changed,
      label: t('members.import.check.summary_changed', {
        count: counts.changed,
        defaultValue_one: 'member you have that changes',
        defaultValue_other: 'members you have that change',
      }),
    },
    {
      count: counts.unchanged,
      label: t('members.import.check.summary_same', {
        count: counts.unchanged,
        defaultValue_one: 'member you already have, unchanged',
        defaultValue_other: 'members you already have, unchanged',
      }),
    },
    {
      count: counts.review,
      label: t('members.import.check.summary_review', {
        count: counts.review,
        defaultValue_one: 'row to review',
        defaultValue_other: 'rows to review',
      }),
    },
  ].filter((part) => part.count > 0)
  const summaryList = new Intl.ListFormat(i18n.resolvedLanguage, { style: 'long', type: 'conjunction' })
    .formatToParts(summaryParts.map((_, index) => String(index)))
    .map((part, index) => {
      if (part.type !== 'element') return part.value
      const { count, label } = summaryParts[Number(part.value)]
      return (
        <Trans
          key={index}
          i18nKey='members.import.check.summary_part'
          values={{ formattedCount: format(count), label }}
          components={{ strong: strongFigure }}
          defaults='<strong>{{formattedCount}}</strong> {{label}}'
        />
      )
    })
  const rowsLabel = t('members.import.check.summary_rows', {
    count: decided,
    defaultValue_one: 'row',
    defaultValue_other: 'rows',
  })

  const rules: Rule[] = []
  if (counts.changed + counts.unchanged > 0) {
    rules.push({
      key: 'empty',
      tone: 'safe',
      text: t('members.import.check.rule_empty', {
        defaultValue: 'An empty cell never erases a value you already have.',
      }),
    })
  }
  if (plan.notInFile > 0) {
    rules.push({
      key: 'not_in_file',
      tone: 'safe',
      text: t('members.import.check.rule_not_in_file', {
        count: plan.notInFile,
        formattedCount: format(plan.notInFile),
        defaultValue_one: '{{formattedCount}} member you have is not in the file. It is untouched.',
        defaultValue_other: '{{formattedCount}} members you have are not in the file. They are untouched.',
      }),
    })
  }
  if (!hasKey) {
    rules.push({
      key: 'no_key',
      tone: 'warn',
      text: t('members.import.check.rule_no_key', {
        defaultValue: 'We can’t tell who you already have: the file has no member number, email or national ID column.',
      }),
    })
  }
  if (hasUncompared) {
    rules.push({
      key: 'uncompared',
      tone: 'warn',
      text: t('members.import.check.rule_uncompared', {
        defaultValue: 'Mobiles and passwords can’t be compared before importing, so the final figures can differ.',
      }),
    })
  }
  if (inParts) {
    rules.push({
      key: 'parts',
      tone: 'warn',
      text: t('members.import.check.rule_parts', {
        defaultValue:
          'A file this long is checked in parts, so a member repeated far apart in it can be missed here. The import checks every row again, so the final figures can differ.',
      }),
    })
  }

  const queuedSent = plan.groups.review.filter((item) => item.kind === 'queued' && !item.out).length
  const { add, update } = plan.submit
  const sendable = add + update + queuedSent + uncomparedUnchanged + labelled > 0
  // A row still being re-checked is in no group yet: the import waits for it rather than dropping it
  const busy = checking || refreshing || Boolean(checkError) || counts.pending > 0
  const canSubmit = sendable && !busy && !submitting && !labelsBlocked
  // What the import does to the new, changed and queued rows; undefined when it does nothing to them
  const actionLabel = (): string | undefined => {
    const formatted = { formattedAdd: format(add), formattedUpdate: format(update) }
    if (add > 0 && update > 0) {
      return t('members.import.check.submit_both', {
        ...formatted,
        count: add,
        defaultValue_one: 'Import {{formattedAdd}} new member and update {{formattedUpdate}}',
        defaultValue_other: 'Import {{formattedAdd}} new members and update {{formattedUpdate}}',
      })
    }
    if (add > 0) {
      return t('members.import.check.submit_add', {
        count: add,
        formattedCount: formatted.formattedAdd,
        defaultValue_one: 'Import {{formattedCount}} new member',
        defaultValue_other: 'Import {{formattedCount}} new members',
      })
    }
    if (update > 0) {
      return t('members.import.check.submit_update', {
        count: update,
        formattedCount: formatted.formattedUpdate,
        defaultValue_one: 'Update {{formattedCount}} member',
        defaultValue_other: 'Update {{formattedCount}} members',
      })
    }
    if (queuedSent > 0) {
      return t('members.import.check.submit_review', {
        count: queuedSent,
        formattedCount: format(queuedSent),
        defaultValue_one: 'Import {{formattedCount}} row for review',
        defaultValue_other: 'Import {{formattedCount}} rows for review',
      })
    }
    if (uncomparedUnchanged > 0) {
      return t('members.import.check.submit_uncompared', {
        count: uncomparedUnchanged,
        formattedCount: format(uncomparedUnchanged),
        defaultValue_one: 'Import the mobile or password of {{formattedCount}} member',
        defaultValue_other: 'Import the mobiles or passwords of {{formattedCount}} members',
      })
    }
    return undefined
  }
  const submitLabel = () => {
    if (checkError) return t('members.import.check.submit_unavailable', { defaultValue: 'Import' })
    if (busy) return t('members.import.check.submit_busy', { defaultValue: 'Checking the file' })
    const action = actionLabel()
    if (labelled === 0) return action ?? t('members.import.check.submit_none', { defaultValue: 'Nothing to import' })
    if (action) {
      // The action is a sentence of its own, with its own plural: i18next takes one count per key
      return t('members.import.check.submit_action_and_label', {
        action,
        count: labelled,
        formattedCount: format(labelled),
        defaultValue_one: '{{action}} and label {{formattedCount}} member',
        defaultValue_other: '{{action}} and label {{formattedCount}} members',
      })
    }
    return t('members.import.check.submit_label', {
      count: labelled,
      formattedCount: format(labelled),
      defaultValue_one: 'Label {{formattedCount}} member',
      defaultValue_other: 'Label {{formattedCount}} members',
    })
  }

  const notes: string[] = []
  if (queuedSent > 0) {
    notes.push(
      t('members.import.check.note_review', {
        count: queuedSent,
        formattedCount: format(queuedSent),
        defaultValue_one: '{{formattedCount}} row is kept in Members for you to answer.',
        defaultValue_other: '{{formattedCount}} rows are kept in Members for you to answer.',
      })
    )
  }
  if (counts.leftOut > 0) {
    notes.push(
      t('members.import.check.note_left_out', {
        count: counts.leftOut,
        formattedCount: format(counts.leftOut),
        defaultValue_one: '{{formattedCount}} row is not imported.',
        defaultValue_other: '{{formattedCount}} rows are not imported.',
      })
    )
  }

  const pager = (
    <Card.Body>
      <PrevNextPagination
        text={t('members.import.check.range', {
          from: format(from + 1),
          to: format(Math.min(from + PAGE, total)),
          total: format(total),
          defaultValue: '{{from}}–{{to}} of {{total}}',
        })}
        hasPrevious={page > 0}
        hasNext={page < pages - 1}
        onPrevious={() => setPageIndex(page - 1)}
        onNext={() => setPageIndex(page + 1)}
      />
    </Card.Body>
  )

  let list: ReactNode = null
  if (total === 0) {
    list = (
      <Card.Body>
        <EmptyState size='sm' icon={CheckIcon} title={groupCopy[group].empty} />
      </Card.Body>
    )
  } else if (group === 'review') {
    list = reviewPage.map((entry) => {
      if (entry.kind === 'group') {
        const { group: duplicate, placedAt } = entry
        return (
          <DuplicateCard
            key={`group:${duplicate.id}`}
            group={duplicate}
            records={records}
            rowNumberOf={rowNumber}
            placedAt={placedAt}
            keptRow={keptRow(duplicate, answers)}
            out={answers.out}
            onKeep={keepRow}
            onOut={outRow}
          />
        )
      }
      const { row, item, answer: answeredAs } = entry
      if (!item && !answeredAs) return null
      if (item) {
        return (
          <CheckReviewCard
            key={`row:${row}`}
            item={item}
            rowNumber={rowNumber(row)}
            record={records[row]}
            onFix={fixRow}
            onWithout={withoutRow}
            onOut={outRow}
            onRestore={restore}
            onNext={focusNext}
          />
        )
      }
      return (
        <AnsweredCard
          key={`row:${row}`}
          row={row}
          rowNumber={rowNumber(row)}
          record={records[row]}
          answer={answeredAs}
          onRestore={(field) => withoutRow(row, field, false)}
        />
      )
    })
  } else {
    // A value the row is imported without is not sent, so it is not shown
    const shownRecords = records.map((record, row) => {
      const drop = droppedByRow.get(row)
      return drop ? { ...record, ...Object.fromEntries(drop.map((field) => [field, ''])) } : record
    })
    const members = {
      table,
      records: shownRecords,
      rows: memberPage,
      title: groupCopy[group].title,
      labelOf,
      targets,
    }
    list = group === 'changed' ? <ChangedMembers {...members} /> : <NewMembers {...members} />
  }

  const rulesList = rules.length > 0 && (
    <Card.Root
      variant='frame'
      as='section'
      aria-label={t('members.import.check.rules_label', { defaultValue: 'What will and will not change' })}
    >
      {rules.map((rule) => (
        <Card.Body key={rule.key}>
          <Flex gap='3' align='flex-start'>
            <Icon as={RULE_ICON[rule.tone]} color={RULE_COLOR[rule.tone]} flexShrink={0} aria-hidden />
            <Text textStyle='body-sm' color='fg.muted'>
              {rule.text}
            </Text>
          </Flex>
        </Card.Body>
      ))}
    </Card.Root>
  )

  return (
    <Stack gap='5'>
      {checkError ? (
        <Stack gap='3'>
          <ListStateAlert
            error={checkError}
            title={t('members.import.check.error_title', { defaultValue: 'The file could not be checked.' })}
            fallback={t('members.import.check.error_fallback', { defaultValue: 'Nothing has been imported.' })}
            mb='0'
          />
          <Flex>
            <Button type='button' variant='outline' onClick={onRetry}>
              {t('members.import.check.retry', { defaultValue: 'Try again' })}
            </Button>
          </Flex>
        </Stack>
      ) : checking ? (
        <ListLoader aria-label={t('members.import.check.checking', { defaultValue: 'Checking the file' })} />
      ) : (
        <>
          {decided > 0 && summaryParts.length > 0 && (
            <Text textStyle='body-sm' color='fg.muted'>
              <Trans
                i18nKey='members.import.check.summary_head'
                values={{ formattedCount: format(decided), rows: rowsLabel }}
                components={{ strong: strongFigure }}
                defaults='Your file has <strong>{{formattedCount}}</strong> {{rows}}:'
              />{' '}
              {summaryList}.
            </Text>
          )}

          <RadioCard.Root
            aria-label={t('members.import.check.tiles_label', { defaultValue: 'Members of the file by group' })}
            value={group}
            onValueChange={({ value }) => {
              if (value) pick(value as CheckGroup)
            }}
          >
            <Grid templateColumns={{ base: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' }} gap='3'>
              {tiles.map((tile) => (
                <RadioCard.Item key={tile.group} value={tile.group}>
                  <RadioCard.ItemHiddenInput />
                  <RadioCard.ItemControl>
                    <RadioCard.ItemContent>
                      <Stat.Root as='span'>
                        <Stat.Label as='span'>{tile.label}</Stat.Label>
                        <Stat.ValueText
                          as='span'
                          color={tile.count === 0 ? 'fg.subtle' : tile.group === 'review' ? 'fg.warning' : undefined}
                        >
                          {format(tile.count)}
                        </Stat.ValueText>
                        <Stat.HelpText as='span'>{tile.sub}</Stat.HelpText>
                      </Stat.Root>
                    </RadioCard.ItemContent>
                  </RadioCard.ItemControl>
                </RadioCard.Item>
              ))}
            </Grid>
          </RadioCard.Root>

          {rulesList}

          <Card.Root ref={listRef} variant='frame' as='section' tabIndex={-1} aria-label={groupCopy[group].title}>
            <Card.Header>
              <SectionHeader
                title={groupCopy[group].title}
                description={groupCopy[group].description}
                actions={
                  group === 'review' && counts.review > 0 ? (
                    <Button type='button' size='sm' variant='outline' onClick={download}>
                      <Icon as={DownloadFileIcon} />
                      {t('members.import.check.download', {
                        count: counts.review,
                        formattedCount: format(counts.review),
                        defaultValue_one: 'Download this row',
                        defaultValue_other: 'Download these {{formattedCount}} rows',
                      })}
                    </Button>
                  ) : undefined
                }
              />
            </Card.Header>
            {/* Always mounted, so a screen reader announces each new status */}
            <Box role='status' aria-live='polite'>
              {status && (
                <Card.Body>
                  <Flex gap='1.5' align='flex-start'>
                    <Icon
                      as={status.tone === 'done' ? CheckIcon : InfoIcon}
                      color={status.tone === 'done' ? 'fg.success' : 'fg.muted'}
                      flexShrink={0}
                      aria-hidden
                    />
                    <Text textStyle='body-sm' color={status.tone === 'done' ? 'fg.success' : 'fg.muted'}>
                      {status.text}
                    </Text>
                  </Flex>
                </Card.Body>
              )}
            </Box>
            {list}
            {total > PAGE && pager}
          </Card.Root>
          {labelsBox}
        </>
      )}

      {/* Only the footer is a form: Enter in the review list or the labels must not start the import */}
      <Flex
        as='form'
        direction={{ base: 'column-reverse', md: 'row' }}
        justify='flex-end'
        align={{ md: 'center' }}
        gap='3'
        onSubmit={(event) => {
          event.preventDefault()
          // An unavailable submit is aria-disabled, not disabled, so it can still be clicked: the guard is here
          if (canSubmit) onSubmit()
        }}
      >
        <Flex gap='1.5' align='center' me={{ md: 'auto' }}>
          <Icon as={ShieldCheckIcon} color='fg.success' aria-hidden />
          <Text textStyle='body-sm' color='fg.muted'>
            {t('members.import.check.nothing_changed', { defaultValue: 'Nothing has changed yet.' })}
          </Text>
        </Flex>
        <Button type='button' variant='ghost' onClick={onCancel} disabled={submitting}>
          {t('actions.cancel', { defaultValue: 'Cancel' })}
        </Button>
        <Button type='button' variant='outline' onClick={onBack} disabled={submitting}>
          <Icon as={BackIcon} />
          {t('members.import.back', { defaultValue: 'Back' })}
        </Button>
        <Button
          type='submit'
          variant={canSubmit ? undefined : 'off'}
          aria-disabled={canSubmit ? undefined : true}
          aria-describedby={
            [!busy && !sendable && nothingId, labelsBlocked && labelsId].filter(Boolean).join(' ') || undefined
          }
          loading={submitting}
          multiline
        >
          {submitLabel()}
        </Button>
      </Flex>
      {labelsBlocked && (
        <Text id={labelsId} role='alert' textStyle='body-sm' color='fg.error' textAlign={{ md: 'end' }}>
          {t('members.import.check.labels_blocked', { defaultValue: 'Fix the labels above to import.' })}
        </Text>
      )}
      {!busy && !sendable && (
        <Text id={nothingId} role='alert' textStyle='body-sm' color='fg.error' textAlign={{ md: 'end' }}>
          {t('members.import.check.nothing_to_import', {
            defaultValue: 'Every row is already the same, or not imported.',
          })}
        </Text>
      )}
      {!busy && sendable && notes.length > 0 && (
        <Text textStyle='body-sm' color='fg.muted' textAlign={{ md: 'end' }}>
          {notes.join(' ')}
        </Text>
      )}
    </Stack>
  )
}
