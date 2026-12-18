import {
  Alert,
  Box,
  Button,
  Card,
  Flex,
  Grid,
  Heading,
  Icon,
  Link,
  List,
  Progress,
  Stack,
  Stat,
  Text,
} from '@chakra-ui/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import {
  DownloadFileIcon,
  ErrorIcon,
  ForwardIcon,
  ResetIcon,
  SparklesIcon,
  SuccessIcon,
  WarningIcon,
} from '~theme/icons'
import type { Table } from '~components/Spreadsheet/readTable'
import { Footnote } from '~components/ui/Footnote'
import { SectionHeader } from '~components/ui/SectionHeader'
import { useImportRecord } from '~queries/member-imports'
import { useMembersCount } from '~queries/members'
import { AnalyticsEvents, trackAnalyticsEvent } from '~utils/analytics'
import { csvDialect, downloadTextFile, toCsv } from '~utils/csv'
import { type FailedRow, type JobError, failedRowsSheet, mapFailedRows } from './failedRows'
import type { ColumnTarget } from './autoMatch'
import type { MemberRecord } from './detectIssues'
import { RevertRefusalMessage, RevertUnconfirmedMessage, UndoImportDialog } from './UndoImportDialog'
import type { DroppedContact } from './payload'
import { quotedList } from './quotedList'
import type { ReceiptItem } from './receipt'
import type { ReturnToKind } from './returnTo'
import { useImportJob } from './useImportJob'
import { useRevertJob } from './useRevertJob'

/** How many failed rows the receipt lists before pointing to the download */
const LISTED_FAILURES = 10

/** How often the undo window is checked against the clock, so the undo line goes once it has passed */
const UNDO_CHECK_MS = 60_000

export type NextAction = 'create_vote' | 'return' | 'members' | 'new_members' | 'review'

type DoneStepProps = {
  jobId: string
  table: Table
  targets: ColumnTarget[]
  records: MemberRecord[]
  importId: string
  sourceRows: number[]
  /** Contacts left out before sending: listed with the job's errors, since the member was imported without them */
  dropped: DroppedContact[]
  /** Rows of the file that were not sent: left out by the user, or not answered */
  notImported: number
  /** The labels the import put on its members, by name */
  labelNames: string[]
  /** The labels created for this import, by name: they stay when the import fails */
  createdLabels: string[]
  receipt: ReceiptItem[]
  returnTo: ReturnToKind | null
  onNext: (next: NextAction) => void
  /** The job failed before adding any row: the review is shown again, with the choices still made */
  onRetry: () => void
  /** Starts another file from the upload step */
  onAgain: () => void
  /** The job ended: it no longer needs following from the members list */
  onSettled: () => void
  /** Reads the outcome out in the wizard's live region, which stays mounted */
  onAnnounce: (text: string) => void
}

export const DoneStep = ({
  jobId,
  importId,
  table,
  targets,
  records,
  sourceRows,
  dropped,
  notImported,
  labelNames,
  createdLabels,
  receipt,
  returnTo,
  onNext,
  onRetry,
  onAgain,
  onSettled,
  onAnnounce,
}: DoneStepProps) => {
  const { t, i18n } = useTranslation()
  const format = (value: number) => value.toLocaleString(i18n.resolvedLanguage)
  const job = useImportJob(jobId)
  const record = useImportRecord(importId)
  const undo = useRevertJob(importId)
  const membersCount = useMembersCount()
  // The outcome's time: the count is only shown once it was fetched after that, so it never reads the count from before
  const [settledAt, setSettledAt] = useState<number>()
  const [undoneAt, setUndoneAt] = useState<number>()
  const undoneHeading = useRef<HTMLHeadingElement>(null)
  const countSince = (since: number | undefined) =>
    since !== undefined && !membersCount.isError && membersCount.dataUpdatedAt > since ? membersCount.total : undefined
  const [undoOpen, setUndoOpen] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), UNDO_CHECK_MS)
    return () => clearInterval(timer)
  }, [])
  // The dialog closes once the undo has an outcome: a refusal or a failure is shown in place, and a retry reopens it
  const undoStatus = undo.state.status
  useEffect(() => {
    if (undoStatus !== 'idle' && undoStatus !== 'pending') setUndoOpen(false)
  }, [undoStatus])
  const completed = job.completed
  useEffect(() => {
    if ((completed || job.failed) && settledAt === undefined) setSettledAt(Date.now())
  }, [completed, job.failed, settledAt])
  useEffect(() => {
    if (undoStatus === 'done' && undoneAt === undefined) setUndoneAt(Date.now())
  }, [undoStatus, undoneAt])
  // The undo's outcome is read out and its heading takes the focus, as the import's outcome does
  useEffect(() => {
    if (undoStatus !== 'done') return
    undoneHeading.current?.focus()
    onAnnounce(t('members.import.undone.announce', { defaultValue: 'Import undone.' }))
  }, [undoStatus, onAnnounce, t])
  const total = countSince(settledAt)
  // A failed job wrote nothing, so the count the page already has is the right one: no fetch follows a failure
  const unchangedTotal = membersCount.isError ? undefined : membersCount.total
  const added = job.data?.result?.added ?? 0
  const updated = job.data?.result?.updated ?? 0
  const unchanged = job.data?.result?.unchanged ?? 0
  const review = job.data?.result?.review ?? 0
  // Only a record that completed can be undone, and only until its window closes or a refusal says it has
  const revertibleUntil = record.data?.status === 'completed' ? record.data.revertibleUntil : null
  const undoClosed =
    undo.state.status === 'refused' &&
    (undo.state.refusal.kind === 'pastWindow' || undo.state.refusal.kind === 'notRevertible')
  const undoableUntil = !undoClosed && revertibleUntil && now < Date.parse(revertibleUntil) ? revertibleUntil : null
  const failures = useMemo(
    () => mapFailedRows(job.errors, sourceRows, table, dropped),
    [job.errors, sourceRows, table, dropped]
  )

  useEffect(() => {
    if (completed || job.failed) onSettled()
  }, [completed, job.failed, onSettled])

  // An import that only updated members has no new member to count: it gets a neutral heading, not "0 members added"
  const headline =
    added > 0
      ? t('members.import.done.added', {
          count: added,
          formattedCount: format(added),
          defaultValue_one: '{{formattedCount}} member added',
          defaultValue_other: '{{formattedCount}} members added',
        })
      : t('members.import.done.done_heading', { defaultValue: 'Import done' })
  const batchRows = failures.rows.filter((row) => row.reasons.some((error) => error.reason === 'batch'))
  const otherRows = failures.rows.filter((row) => !batchRows.includes(row))
  // A batch whose lines fall outside the rows sent still counts on the batch card, a row per line
  const unplacedBatch = failures.unplaced.filter((error) => error.reason === 'batch')
  const unplacedOther = failures.unplaced.filter((error) => error.reason !== 'batch')
  const unplacedBatchRows = unplacedBatch.reduce(
    (sum, error) => sum + (error.lineEnd ?? error.line) - error.line + 1,
    0
  )
  const batchCount = batchRows.length + unplacedBatchRows
  const otherCount = otherRows.length + unplacedOther.length
  const batchTitle = t('members.import.done.batch_title', {
    count: batchCount,
    defaultValue_one: 'One row may not have been imported',
    defaultValue_other: '{{count}} rows may not have been imported',
  })
  const failedTitle = t('members.import.done.failed_title', {
    count: otherCount,
    defaultValue_one: 'One row was imported without a value we couldn’t use',
    defaultValue_other: '{{count}} rows were imported without a value we couldn’t use',
  })
  // A failed job says so in its own alert, so only a finished import is read out here. The failure
  // cards' titles go with the count, so a screen reader hears what the sighted user sees
  useEffect(() => {
    if (!completed) return
    onAnnounce(
      [headline, batchCount > 0 ? batchTitle : '', otherCount > 0 ? failedTitle : ''].filter(Boolean).join('. ')
    )
  }, [completed, headline, batchCount, batchTitle, otherCount, failedTitle, onAnnounce])

  const describe = (error: JobError) => {
    switch (error.reason) {
      case 'email':
        return t('members.import.done.failed_email', { defaultValue: 'The email isn’t valid, so it was left out.' })
      case 'phone':
        return t('members.import.done.failed_phone', { defaultValue: 'The mobile isn’t valid, so it was left out.' })
      case 'birth_date':
        return t('members.import.done.failed_birth_date', {
          defaultValue: 'The birth date isn’t one we can read, so it was left out.',
        })
      // The backend's text for a batch quotes the stored members, so the list never shows it
      case 'batch':
        return t('members.import.done.failed_batch', { defaultValue: 'It may not have been imported.' })
      default:
        return error.message
    }
  }

  const downloadFailures = () => {
    const sheet = failedRowsSheet(
      table,
      targets,
      records,
      failures.rows,
      t('members.import.done.problem_column', { defaultValue: 'Problem' }),
      describe
    )
    // Written the way a spreadsheet in the reader's language opens it: separator and decimal mark.
    downloadTextFile('members-import-problems.csv', toCsv(sheet, csvDialect(i18n.language)), 'text/csv;charset=utf-8')
    trackAnalyticsEvent({
      name: AnalyticsEvents.MembersImportErrorsDownloaded,
      props: { count: failures.rows.length },
    })
  }

  const nameOf = (row: FailedRow) =>
    [records[row.tableRow]?.name, records[row.tableRow]?.surname].filter(Boolean).join(' ') ||
    t('members.import.review.no_name', { defaultValue: 'No name' })

  const returnLabel =
    returnTo === 'draft'
      ? t('members.import.done.back_to_draft', { defaultValue: 'Back to your draft' })
      : returnTo === 'vote'
        ? t('members.import.done.back_to_vote', { defaultValue: 'Back to the vote' })
        : t('members.import.done.back', { defaultValue: 'Go back' })

  // The upsert job is all or nothing: a failed job wrote no row, so the file can be sent again
  if (job.failed) {
    return (
      <Card.Root variant='section' size='sm' gap='4' alignItems='flex-start'>
        <Icon as={ErrorIcon} boxSize='icon.xl' color='fg.error' aria-hidden />
        <Heading as='h2' textStyle='section-title'>
          {t('members.import.done.not_imported_heading', { defaultValue: 'It could not be imported' })}
        </Heading>
        <Stack gap='1' role='alert'>
          <Text color='fg.muted'>
            {t('members.import.done.failed_nothing', { defaultValue: 'No member was added or changed.' })}
          </Text>
          {unchangedTotal !== undefined && (
            <Text color='fg.muted'>
              {t('members.import.done.failed_count', {
                count: unchangedTotal,
                formattedCount: format(unchangedTotal),
                defaultValue_one: 'You have the same {{formattedCount}} member as before.',
                defaultValue_other: 'You have the same {{formattedCount}} members as before.',
              })}
            </Text>
          )}
          {createdLabels.length > 0 && (
            <Text color='fg.muted'>
              {t('members.import.done.failed_labels', {
                count: createdLabels.length,
                labels: quotedList(t, i18n.resolvedLanguage, createdLabels),
                defaultValue_one: 'The label {{labels}} was created before the import, and it stays.',
                defaultValue_other: 'The labels {{labels}} were created before the import, and they stay.',
              })}
            </Text>
          )}
        </Stack>
        <Flex gap='3' wrap='wrap'>
          <Button onClick={onRetry}>{t('common.retry', { defaultValue: 'Try again' })}</Button>
          <Button variant='outline' onClick={() => onNext('members')}>
            {t('members.import.done.back_to_members', { defaultValue: 'Back to members' })}
          </Button>
        </Flex>
      </Card.Root>
    )
  }

  if (job.lost) {
    return (
      <Card.Root variant='section' size='sm' gap='4' alignItems='flex-start'>
        <Icon as={WarningIcon} boxSize='icon.xl' color='fg.warning' aria-hidden />
        <Heading as='h2' textStyle='section-title'>
          {t('members.import.done.unknown_heading', { defaultValue: 'We can’t tell how the import is going' })}
        </Heading>
        <Text role='alert' color='fg.muted'>
          {t('members.import.done.unknown', {
            defaultValue:
              'We lost touch with the import. It may still be running or may have finished: check the list in Members before importing this file again.',
          })}
        </Text>
        <Flex gap='3' wrap='wrap'>
          <Button onClick={() => void job.refetch()} loading={job.isFetching}>
            {t('members.import.done.check_again', { defaultValue: 'Check again' })}
          </Button>
          <Button variant='outline' onClick={() => onNext('members')}>
            {t('members.import.done.back_to_members', { defaultValue: 'Back to members' })}
          </Button>
        </Flex>
      </Card.Root>
    )
  }

  if (!completed) {
    const result = job.data?.result
    return (
      <Card.Root variant='section' size='sm'>
        <Stack gap='4'>
          <Heading as='h2' textStyle='section-title'>
            {t('members.import.done.importing', { defaultValue: 'Importing the members' })}
          </Heading>
          <Progress.Root variant='job' value={job.progress}>
            <Progress.Track aria-label={t('members.import.banner.label', { defaultValue: 'Import progress' })}>
              <Progress.Range />
            </Progress.Track>
          </Progress.Root>
          {result?.total !== undefined && (
            <Text textStyle='figure' color='fg'>
              {t('members.import.done.rows', {
                done: format(
                  (result.added ?? 0) + (result.updated ?? 0) + (result.unchanged ?? 0) + (result.review ?? 0)
                ),
                total: format(result.total),
                defaultValue: 'Row {{done}} of {{total}}',
              })}
            </Text>
          )}
          <Text textStyle='body-sm' color='fg.muted'>
            <Text as='strong' textStyle='body-strong' color='fg'>
              {t('members.import.done.leave_title', { defaultValue: 'You can leave this page or close it.' })}
            </Text>{' '}
            {t('members.import.done.leave_carries_on', {
              defaultValue:
                'The import carries on by itself. When you come back you will see how it went, here and in Members.',
            })}
          </Text>
          <Box>
            <Button variant='outline' onClick={() => onNext('members')}>
              {t('members.import.done.back_while', { defaultValue: 'Back to Members while it finishes' })}
            </Button>
          </Box>
        </Stack>
      </Card.Root>
    )
  }

  if (undo.state.status === 'done') {
    const { removed, restored } = undo.state
    const undoneTotal = countSince(undoneAt)
    return (
      <Card.Root variant='section' size='sm' gap='4' alignItems='flex-start'>
        <Icon as={ResetIcon} boxSize='icon.xl' color='fg.muted' aria-hidden />
        <Heading as='h2' ref={undoneHeading} tabIndex={-1} textStyle='section-title'>
          {t('members.import.undone.heading', { defaultValue: 'Import undone' })}
        </Heading>
        <Stack gap='1'>
          {undoneTotal !== undefined && (
            <Text color='fg.muted'>
              <Trans
                i18nKey='members.import.undone.members'
                count={undoneTotal}
                values={{ formattedCount: format(undoneTotal) }}
                components={{ strong: <Text as='strong' textStyle='body-strong' color='fg' /> }}
                tOptions={{
                  defaultValue_one: 'You have <strong>{{formattedCount}}</strong> member again.',
                  defaultValue_other: 'You have <strong>{{formattedCount}}</strong> members again.',
                }}
                defaults='You have <strong>{{formattedCount}}</strong> members again.'
              />
            </Text>
          )}
          {removed !== undefined && removed > 0 && (
            <Text textStyle='body-sm' color='fg.muted'>
              {t('members.import.undone.removed', {
                count: removed,
                formattedCount: format(removed),
                defaultValue_one: 'One new member was removed.',
                defaultValue_other: '{{formattedCount}} new members were removed.',
              })}
            </Text>
          )}
          {restored !== undefined && restored > 0 && (
            <Text textStyle='body-sm' color='fg.muted'>
              {t('members.import.undone.restored', {
                count: restored,
                formattedCount: format(restored),
                defaultValue_one: 'One member got back the data it had.',
                defaultValue_other: '{{formattedCount}} members got back the data they had.',
              })}
            </Text>
          )}
        </Stack>
        <Flex gap='3' wrap='wrap'>
          <Button onClick={onAgain}>{t('members.import.done.again', { defaultValue: 'Import another file' })}</Button>
          <Button variant='outline' onClick={() => onNext('members')}>
            {t('members.import.done.go_to_members', { defaultValue: 'Go to Members' })}
          </Button>
        </Flex>
      </Card.Root>
    )
  }

  const receiptText = (item: ReceiptItem) => {
    const list = (columns: string[]) => columns.map((column) => `“${column}”`).join(', ')
    switch (item.kind) {
      case 'matched':
        return t('members.import.done.receipt_matched', {
          matched: item.matched,
          total: item.total,
          columns: list(item.columns),
          defaultValue: 'Matched {{matched}} of {{total}} columns: {{columns}}.',
        })
      case 'encoding':
        return t('members.import.done.receipt_encoding', {
          defaultValue: 'Read the accents in your file correctly (it was saved in an older Windows format).',
        })
      case 'title_rows':
        return t('members.import.done.receipt_title_rows', {
          count: item.count,
          defaultValue_one: 'Skipped the title row above your column names.',
          defaultValue_other: 'Skipped the {{count}} title rows above your column names.',
        })
      case 'trimmed':
        return t('members.import.done.receipt_trimmed', {
          count: item.count,
          formattedCount: format(item.count),
          defaultValue_one: 'Removed extra spaces from one cell.',
          defaultValue_other: 'Removed extra spaces from {{formattedCount}} cells.',
        })
      case 'leading_zeros':
        return t('members.import.done.receipt_leading_zeros', {
          count: item.count,
          formattedCount: format(item.count),
          defaultValue_one: 'Kept the leading zeros of one value, like 00123.',
          defaultValue_other: 'Kept the leading zeros of {{formattedCount}} values, like 00123.',
        })
      case 'european_dates':
        return t('members.import.done.receipt_dates', {
          count: item.count,
          formattedCount: format(item.count),
          defaultValue_one: 'Read one birth date written day first (31/12/1990).',
          defaultValue_other: 'Read {{formattedCount}} birth dates written day first (31/12/1990).',
        })
      case 'duplicates':
        return t('members.import.done.receipt_duplicates', {
          count: item.count,
          defaultValue_one: 'Left out one repeated row, as you chose.',
          defaultValue_other: 'Left out {{count}} repeated rows, as you chose.',
        })
      case 'left_out':
        return t('members.import.done.receipt_left_out', {
          columns: list(item.columns),
          defaultValue: 'Left out {{columns}}, as you chose.',
        })
      case 'kept_extra':
        return t('members.import.done.receipt_extra', {
          columns: list(item.columns),
          defaultValue: 'Kept {{columns}} as extra info.',
        })
    }
  }

  // One download covers every failed row: it sits on the last card shown
  const downloadButton = failures.rows.length > 0 && (
    <Button size='sm' variant='outline' onClick={downloadFailures}>
      <Icon as={DownloadFileIcon} />
      {t('members.import.done.download_failed', {
        count: failures.rows.length,
        defaultValue_one: 'Download the row',
        defaultValue_other: 'Download the {{count}} rows',
      })}
    </Button>
  )

  const listRow = (row: FailedRow) => (
    <List.Item key={row.tableRow}>
      <Text as='span' textStyle='figure' color='fg.muted'>
        {t('members.import.review.row_number', { row: row.rowNumber, defaultValue: 'Row {{row}}' })}
      </Text>{' '}
      · {nameOf(row)} · {row.reasons.map(describe).join(' ')}
    </List.Item>
  )

  const figures = [
    {
      key: 'new',
      label: t('members.import.done.figure_new', { defaultValue: 'New' }),
      value: added,
    },
    {
      key: 'updated',
      label: t('members.import.done.figure_updated', { defaultValue: 'Updated' }),
      value: updated,
    },
    {
      key: 'unchanged',
      label: t('members.import.done.figure_unchanged', { defaultValue: 'Already the same' }),
      value: unchanged,
    },
    {
      key: 'review',
      label: t('members.import.done.figure_review', { defaultValue: 'Kept for review' }),
      value: review,
    },
    {
      key: 'not_imported',
      label: t('members.import.done.figure_not_imported', { defaultValue: 'Not imported' }),
      value: notImported,
    },
  ].filter((figure) => figure.value > 0)

  const undoFailure = () => {
    switch (undo.state.status) {
      case 'refused':
        return (
          <Alert.Root status='error' layout='compact' role='alert'>
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>
                {t('members.import.undo.not_undone', { defaultValue: 'The import was not undone. Nothing changed.' })}
              </Alert.Title>
              <Alert.Description>
                <RevertRefusalMessage refusal={undo.state.refusal} />
              </Alert.Description>
            </Alert.Content>
          </Alert.Root>
        )
      case 'failed':
        return (
          <Alert.Root status='error' layout='compact' role='alert'>
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>
                {t('members.import.undo.failed', { defaultValue: 'The import could not be undone.' })}
              </Alert.Title>
              {!undo.state.canRetry && (
                <Alert.Description>
                  {t('members.import.undo.failed_no_retry', {
                    defaultValue: 'Reload the page to see its current state.',
                  })}
                </Alert.Description>
              )}
            </Alert.Content>
            {undo.state.canRetry && (
              <Button size='sm' variant='outline' onClick={undo.start}>
                {t('common.retry', { defaultValue: 'Try again' })}
              </Button>
            )}
          </Alert.Root>
        )
      case 'unconfirmed':
        return (
          <Alert.Root status='warning' layout='compact' role='alert'>
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Description>
                <RevertUnconfirmedMessage />
              </Alert.Description>
            </Alert.Content>
          </Alert.Root>
        )
      default:
        return null
    }
  }

  return (
    <Stack gap='5'>
      <Flex align='center' gap='3'>
        <Icon as={SuccessIcon} boxSize='icon.xl' color='fg.success' aria-hidden />
        <Box>
          <Heading as='h2' textStyle='section-title'>
            {headline}
          </Heading>
          {/* ph-no-capture: the file name can be personal */}
          <Text textStyle='body-sm' color='fg.muted' className='ph-no-capture'>
            {t('members.import.done.from_file', { file: table.fileName, defaultValue: 'From {{file}}' })}
          </Text>
          {total !== undefined && (
            <Text textStyle='body-sm' color='fg.muted'>
              <Trans
                i18nKey='members.import.done.members_now'
                count={total}
                values={{ formattedCount: format(total) }}
                components={{ strong: <Text as='strong' textStyle='body-strong' color='fg' /> }}
                tOptions={{
                  defaultValue_one: 'You now have <strong>{{formattedCount}}</strong> member.',
                  defaultValue_other: 'You now have <strong>{{formattedCount}}</strong> members.',
                }}
                defaults='You now have <strong>{{formattedCount}}</strong> members.'
              />
            </Text>
          )}
        </Box>
      </Flex>

      {figures.length > 0 && (
        <Grid templateColumns={{ base: 'repeat(2, minmax(0, 1fr))', md: 'repeat(auto-fit, minmax(0, 1fr))' }} gap='3'>
          {figures.map((figure) => (
            <Card.Root key={figure.key} variant='section' size='sm'>
              <Stat.Root>
                <Stat.Label>{figure.label}</Stat.Label>
                <Stat.ValueText>{format(figure.value)}</Stat.ValueText>
              </Stat.Root>
            </Card.Root>
          ))}
        </Grid>
      )}

      {review > 0 && (
        <Card.Root variant='sunken' size='sm'>
          <SectionHeader
            title={t('members.import.done.review_title', {
              count: review,
              formattedCount: format(review),
              defaultValue_one: '{{formattedCount}} member is waiting in “To review”',
              defaultValue_other: '{{formattedCount}} members are waiting in “To review”',
            })}
            description={t('members.import.done.review_description', {
              defaultValue: 'Each one may be a member you already have. Nothing changes until you answer.',
            })}
            actions={
              <Button onClick={() => onNext('review')}>
                {t('members.import.done.review_now', { defaultValue: 'Review them now' })}
                <Icon as={ForwardIcon} />
              </Button>
            }
          />
        </Card.Root>
      )}

      {labelNames.length > 0 && (
        <Text textStyle='body-sm' color='fg.muted'>
          {t('members.import.done.labels', {
            labels: quotedList(t, i18n.resolvedLanguage, labelNames),
            defaultValue: 'Labels on these members: {{labels}}.',
          })}
        </Text>
      )}

      {receipt.length > 0 && (
        <Card.Root variant='section' size='sm'>
          <SectionHeader
            icon={SparklesIcon}
            title={t('members.import.done.receipt_title', { defaultValue: 'What we did for you' })}
          />
          {/* ph-no-capture: column names can be personal ("Jordi's notes") */}
          <List.Root className='ph-no-capture' variant='marker' size='compact'>
            {receipt.map((item, index) => (
              <List.Item key={`${item.kind}-${index}`}>{receiptText(item)}</List.Item>
            ))}
          </List.Root>
        </Card.Root>
      )}

      {batchCount > 0 && (
        <Card.Root variant='section' size='sm'>
          <SectionHeader title={batchTitle} actions={otherCount === 0 ? downloadButton : undefined} />
          <Text textStyle='body-sm' color='fg.muted'>
            {t('members.import.done.batch_check', {
              defaultValue: 'Check the list before importing them again.',
            })}
          </Text>
          {/* ph-no-capture: names quote the members' data */}
          <List.Root className='ph-no-capture' variant='marker' size='compact'>
            {batchRows.slice(0, LISTED_FAILURES).map(listRow)}
            {unplacedBatch.slice(0, LISTED_FAILURES).map((error, index) => (
              <List.Item key={`unplaced-batch-${index}`}>{describe(error)}</List.Item>
            ))}
          </List.Root>
          {batchRows.length > LISTED_FAILURES && (
            <Text textStyle='body-sm' color='fg.muted' mt='2'>
              {t('members.import.done.more_failed', {
                count: batchRows.length - LISTED_FAILURES,
                defaultValue: 'And {{count}} more in the download.',
              })}
            </Text>
          )}
        </Card.Root>
      )}

      {otherCount > 0 && (
        <Card.Root variant='section' size='sm'>
          <SectionHeader title={failedTitle} actions={downloadButton} />
          {/* ph-no-capture: names and the backend's messages quote the members' data */}
          <List.Root className='ph-no-capture' variant='marker' size='compact'>
            {otherRows.slice(0, LISTED_FAILURES).map(listRow)}
            {unplacedOther.slice(0, LISTED_FAILURES).map((error, index) => (
              <List.Item key={`unplaced-${index}`}>{error.message}</List.Item>
            ))}
          </List.Root>
          {otherRows.length > LISTED_FAILURES && (
            <Text textStyle='body-sm' color='fg.muted' mt='2'>
              {t('members.import.done.more_failed', {
                count: otherRows.length - LISTED_FAILURES,
                defaultValue: 'And {{count}} more in the download.',
              })}
            </Text>
          )}
        </Card.Root>
      )}

      <Flex gap='3' wrap='wrap' align='center'>
        {returnTo ? (
          <Button onClick={() => onNext('return')}>{returnLabel}</Button>
        ) : (
          added === 0 && (
            <Button onClick={() => onNext('members')}>
              {t('members.import.done.go_to_members', { defaultValue: 'Go to Members' })}
              <Icon as={ForwardIcon} />
            </Button>
          )
        )}
        {added > 0 && (
          <Button variant={returnTo || review > 0 ? 'outline' : undefined} onClick={() => onNext('new_members')}>
            {t('members.import.done.show_new', {
              count: added,
              formattedCount: format(added),
              defaultValue_one: 'Show the {{formattedCount}} new member',
              defaultValue_other: 'Show the {{formattedCount}} new members',
            })}
            <Icon as={ForwardIcon} />
          </Button>
        )}
        <Button variant='outline' onClick={() => onNext('create_vote')}>
          {t('members.import.done.create_vote', { defaultValue: 'Create a vote with everyone' })}
        </Button>
        {(returnTo || added > 0) && (
          <Button variant='outline' onClick={() => onNext('members')}>
            {t('members.import.done.go_to_members', { defaultValue: 'Go to Members' })}
          </Button>
        )}
        <Link asChild variant='row-action'>
          <button type='button' onClick={onAgain}>
            {t('members.import.done.again', { defaultValue: 'Import another file' })}
          </button>
        </Link>
      </Flex>

      {undoFailure()}

      {undoableUntil && (
        <Footnote display='flex' alignItems='center' justifyContent='space-between' gap='3' flexWrap='wrap' pt='4'>
          <Text>
            {t('members.import.undo.line', {
              when: new Intl.DateTimeFormat(i18n.language, { dateStyle: 'long', timeStyle: 'short' }).format(
                new Date(undoableUntil)
              ),
              defaultValue: 'Wrong file? You can undo it until {{when}}.',
            })}
          </Text>
          <Button size='sm' variant='outline' onClick={() => setUndoOpen(true)}>
            <Icon as={ResetIcon} />
            {t('members.import.undo.open', { defaultValue: 'Undo this import' })}
          </Button>
        </Footnote>
      )}

      {record.data && (
        <UndoImportDialog
          // A retry from the alert has no confirmation: its pending run shows here
          open={undoOpen || undo.state.status === 'pending'}
          onOpenChange={({ open }) => setUndoOpen(open)}
          record={record.data}
          hadLabels={labelNames.length > 0 || record.data.labels.length > 0}
          pending={undo.state.status === 'pending'}
          onConfirm={undo.start}
        />
      )}
    </Stack>
  )
}
