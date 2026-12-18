import { Button, Card, Flex, Grid, Icon, RadioCard, Stack, Stat, Text } from '@chakra-ui/react'
import { type ReactNode, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PrevNextPagination } from '~components/Pagination/PrevNextPagination'
import type { Table as FileTable } from '~components/Spreadsheet/readTable'
import { EmptyState } from '~components/ui/EmptyState'
import { ListStateAlert } from '~components/ui/ListStateAlert'
import { ListLoader } from '~components/ui/Loader'
import { SectionHeader } from '~components/ui/SectionHeader'
import { BackIcon, CheckIcon, DownloadFileIcon, InfoIcon, ShieldCheckIcon, WarningIcon } from '~theme/icons'
import { csvDialect, downloadTextFile, toCsv } from '~utils/csv'
import { type MemberFieldId, useMemberFields } from '../fields'
import type { ColumnTarget } from './autoMatch'
import {
  type CheckAnswers,
  type CheckCounts,
  type CheckGroup,
  type CheckPlan,
  type DroppableField,
  type ReviewRow,
} from './checkPlan'
import { ChangedMembers, NewMembers } from './CheckMembers'
import { CheckReviewCard, useCheckTexts } from './CheckReviewCard'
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
  onWithout: (row: number, field: DroppableField) => void
  onOut: (row: number, out: boolean) => void
  onFix: (row: number, field: MemberFieldId, value: string) => void
  onBack: () => void
  onCancel: () => void
  onSubmit: () => void
  submitting: boolean
}

/** The group the list opens on: the rows to answer first, then the changes */
const defaultGroup = ({ review, changed }: CheckCounts): CheckGroup => {
  if (review > 0) return 'review'
  return changed > 0 ? 'changed' : 'new'
}

const RULE_ICON = { safe: ShieldCheckIcon, info: InfoIcon, warn: WarningIcon }
const RULE_COLOR = { safe: 'fg.success', info: 'fg.muted', warn: 'fg.warning' } as const

type Rule = { key: string; tone: keyof typeof RULE_ICON; text: string }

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
}: CheckStepProps) => {
  const { t, i18n } = useTranslation()
  const format = (value: number) => value.toLocaleString(i18n.resolvedLanguage)
  const fields = useMemberFields()
  const labelOf = (field: string) => fields.find((entry) => entry.id === field)?.label ?? field
  const texts = useCheckTexts()
  const { counts } = plan

  const [picked, setPicked] = useState<CheckGroup | null>(null)
  const [pageIndex, setPageIndex] = useState(0)
  const group = picked ?? defaultGroup(counts)
  const inputs = useRef(new Map<string, HTMLInputElement>())

  const total = counts[group]
  const pages = Math.max(1, Math.ceil(total / PAGE))
  const page = Math.min(pageIndex, pages - 1)
  const from = page * PAGE
  const reviewPage = group === 'review' ? plan.groups.review.slice(from, from + PAGE) : []
  const memberPage = group === 'review' ? [] : plan.groups[group].slice(from, from + PAGE)

  const pick = (next: CheckGroup) => {
    setPicked(next)
    setPageIndex(0)
  }

  const groupOf = (row: number) => report.duplicates.find((duplicate) => duplicate.rows.includes(row))

  // A row whose duplicate group keeps another row is put back by reopening the group
  const restore = (row: number) => {
    const duplicate = groupOf(row)
    if (duplicate && answers.keeps[duplicate.id] !== undefined && !answers.out.has(row)) onKeep(duplicate.id, null)
    else onOut(row, false)
  }

  const inputRef = (row: number, field: MemberFieldId) => (element: HTMLInputElement | null) => {
    const key = `${row}:${field}`
    if (element) inputs.current.set(key, element)
    else inputs.current.delete(key)
  }

  // Enter on a fix moves to the next card on the page that has an input
  const focusNext = (row: number) => {
    const index = reviewPage.findIndex((item) => item.row === row)
    for (const item of reviewPage.slice(index + 1)) {
      const next = [...inputs.current].find(([key]) => key.startsWith(`${item.row}:`))
      if (next) {
        next[1].focus()
        return
      }
    }
  }

  const download = () => {
    const reasonOf = (message: string): JobError => ({ line: null, lineEnd: null, reason: 'other', message })
    const failed: FailedRow[] = plan.groups.review.map((item) => ({
      tableRow: item.row,
      rowNumber: table.rowNumbers[item.row],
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
      label: t('members.import.check.tile_changed', { defaultValue: 'Change' }),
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

  // Literal keys, so the extractor keeps them
  const summaryParts: string[] = []
  if (counts.new > 0) {
    summaryParts.push(
      t('members.import.check.summary_new', {
        count: counts.new,
        formattedCount: format(counts.new),
        defaultValue_one: '{{formattedCount}} new member',
        defaultValue_other: '{{formattedCount}} new members',
      })
    )
  }
  if (counts.changed > 0) {
    summaryParts.push(
      t('members.import.check.summary_changed', {
        count: counts.changed,
        formattedCount: format(counts.changed),
        defaultValue_one: '{{formattedCount}} member you have, which changes',
        defaultValue_other: '{{formattedCount}} members you have, which change',
      })
    )
  }
  if (counts.unchanged > 0) {
    summaryParts.push(
      t('members.import.check.summary_same', {
        count: counts.unchanged,
        formattedCount: format(counts.unchanged),
        defaultValue_one: '{{formattedCount}} member you have, the same',
        defaultValue_other: '{{formattedCount}} members you have, the same',
      })
    )
  }
  if (counts.review > 0) {
    summaryParts.push(
      t('members.import.check.summary_review', {
        count: counts.review,
        formattedCount: format(counts.review),
        defaultValue_one: '{{formattedCount}} row with a problem',
        defaultValue_other: '{{formattedCount}} rows with a problem',
      })
    )
  }
  const summary = t('members.import.check.summary', {
    count: counts.total,
    formattedCount: format(counts.total),
    list: new Intl.ListFormat(i18n.resolvedLanguage, { style: 'long', type: 'conjunction' }).format(summaryParts),
    defaultValue_one: 'Your file has 1 row: {{list}}.',
    defaultValue_other: 'Your file has {{formattedCount}} rows: {{list}}.',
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

  const queuedSent = plan.groups.review.filter((item) => item.kind === 'queued' && !item.out).length
  const { add, update } = plan.submit
  const sendable = add + update + queuedSent > 0
  const busy = checking || Boolean(checkError)
  const submitLabel = () => {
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
        ...formatted,
        count: add,
        formattedCount: formatted.formattedAdd,
        defaultValue_one: 'Import {{formattedCount}} new member',
        defaultValue_other: 'Import {{formattedCount}} new members',
      })
    }
    if (update > 0) {
      return t('members.import.check.submit_update', {
        ...formatted,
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
    return t('members.import.check.submit_none', { defaultValue: 'Nothing to import' })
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
    list = reviewPage.map((item) => {
      const duplicate = groupOf(item.row)
      return (
        <CheckReviewCard
          key={item.row}
          item={item}
          rowNumber={table.rowNumbers[item.row]}
          record={records[item.row]}
          group={duplicate}
          keptRow={duplicate ? answers.keeps[duplicate.id] : undefined}
          inputRef={inputRef}
          onFix={onFix}
          onWithout={onWithout}
          onKeep={onKeep}
          onOut={onOut}
          onRestore={restore}
          onNext={focusNext}
        />
      )
    })
  } else {
    const members = {
      table,
      records,
      rows: memberPage,
      title: groupCopy[group].title,
      labelOf,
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
    <Stack
      as='form'
      gap='5'
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit()
      }}
    >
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
          {counts.total > 0 && (
            <Text textStyle='body-sm' color='fg.muted'>
              {summary}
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

          <Card.Root variant='frame' as='section' aria-label={groupCopy[group].title}>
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
            {list}
            {total > PAGE && pager}
          </Card.Root>
        </>
      )}

      <Flex direction={{ base: 'column-reverse', md: 'row' }} justify='flex-end' align={{ md: 'center' }} gap='3'>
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
        <Button type='submit' loading={submitting} disabled={busy || !sendable}>
          {submitLabel()}
        </Button>
      </Flex>
      {!busy && (notes.length > 0 || !sendable) && (
        <Text textStyle='body-sm' color='fg.muted' textAlign={{ md: 'end' }}>
          {sendable
            ? notes.join(' ')
            : t('members.import.check.nothing_to_import', {
                defaultValue: 'Every row is already the same, or not imported.',
              })}
        </Text>
      )}
    </Stack>
  )
}
