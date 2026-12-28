import { Box, Button, Card, Flex, Heading, Icon, Link, Progress, Stack, Table, Text } from '@chakra-ui/react'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { ErrorIcon, ForwardIcon, ResetIcon, SuccessIcon, WarningIcon } from '~theme/icons'
import type { Table as FileTable } from '~components/Spreadsheet/readTable'
import { SupportLink } from '~components/Layout/SupportLink'
import { SectionHeader } from '~components/ui/SectionHeader'
import { StatStrip } from '~components/ui/StatStrip'
import { useImportRecord } from '~queries/member-imports'
import { useMembersCount } from '~queries/members'
import { AnalyticsEvents, trackAnalyticsEvent } from '~utils/analytics'
import { csvDialect, downloadTextFile, toCsv } from '~utils/csv'
import { type FailedRow, type JobError, failedRowsSheet, mapFailedRows } from './failedRows'
import type { ColumnTarget } from './autoMatch'
import type { MemberRecord } from './detectIssues'
import type { DroppedContact } from './payload'
import { quotedList } from './quotedList'
import type { ReturnToKind } from './returnTo'
import { REVIEW_RETENTION_DAYS } from '../reviewRetention'
import { ImportUndo, useUndoableUntil } from './ImportUndo'
import { KeptMembers, keptMemberIds, useKeptMemberNames } from './keptMembers'
import { useImportJob } from './useImportJob'
import { useRevertJob } from './useRevertJob'

/** How many failed rows are listed before pointing to the download */
const LISTED_FAILURES = 10

/** A label the import put on members: `members` is how many, `created` when the import created it */
export type ImportedLabel = { id: string; name: string; members: number; created: boolean }

export type NextAction = 'return' | 'members' | 'new_members' | 'import_view' | 'review' | 'labelled'

// The backend's own words for a failed import's rollback, in the job's errors

type DoneStepProps = {
  jobId: string
  table: FileTable
  targets: ColumnTarget[]
  records: MemberRecord[]
  importId: string
  sourceRows: number[]
  /** Contacts left out before sending: listed with the job's errors, since the member was imported without them */
  dropped: DroppedContact[]
  /** Rows of the file that were not sent: left out by the user, or not answered */
  notImported: number
  /** The labels the import put on its members, the ones with members only */
  labels: ImportedLabel[]
  /** The labels created for this import, by name: they stay when the import fails */
  createdLabels: string[]
  returnTo: ReturnToKind | null
  /** The label of a `labelled` action: its members list is filtered to that one label */
  onNext: (next: NextAction, labelId?: string) => void
  /** The job failed before adding any row: the review is shown again, with the choices still made */
  onRetry: () => void
  /** Starts another file from the upload step */
  onAgain: () => void
  /** The job ended: it no longer needs following from the members list */
  onSettled: () => void
  /** The undo finished: the page leaves the steps and reads as the upload again */
  onUndone: () => void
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
  labels,
  createdLabels,
  returnTo,
  onNext,
  onRetry,
  onAgain,
  onSettled,
  onUndone,
  onAnnounce,
}: DoneStepProps) => {
  const { t, i18n } = useTranslation()
  const format = (value: number) => value.toLocaleString(i18n.resolvedLanguage)
  const job = useImportJob(jobId)
  const record = useImportRecord(importId)
  const undo = useRevertJob(importId)
  const undoableUntil = useUndoableUntil(record.data, undo)
  const membersCount = useMembersCount()
  // The outcome's time: the count is only shown once it was fetched after that, so it never reads the count from before
  const [settledAt, setSettledAt] = useState<number>()
  const [undoneAt, setUndoneAt] = useState<number>()
  const undoneHeading = useRef<HTMLHeadingElement>(null)
  const countSince = (since: number | undefined) =>
    since !== undefined && !membersCount.isError && membersCount.dataUpdatedAt > since ? membersCount.total : undefined
  const undoStatus = undo.state.status
  // The members an undo left as they are, named when every one is in the members lists already loaded
  const undoneKept = undo.state.status === 'done' ? (undo.state.keptMembers ?? []) : []
  const undoneKeptNames = useKeptMemberNames(undoneKept)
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
    onUndone()
  }, [undoStatus, onAnnounce, onUndone, t])
  const total = countSince(settledAt)
  // A failed job wrote nothing, so the count the page already has is the right one: no fetch follows a failure
  const unchangedTotal = membersCount.isError ? undefined : membersCount.total
  const added = job.data?.result?.added ?? 0
  const updated = job.data?.result?.updated ?? 0
  const unchanged = job.data?.result?.unchanged ?? 0
  const review = job.data?.result?.review ?? 0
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

  // The members a rollback left as they are, named by the members lists already cached: the job's errors carry only ids
  const keptMembers = keptMemberIds(job.errors)
  const keptNames = useKeptMemberNames(keptMembers)
  // The job's errors are read once it ends, so they are read again when the record settles and the rollback is over
  const recordStatus = record.data?.status
  useEffect(() => {
    if (job.failed && recordStatus && recordStatus !== 'running') void job.refetch()
  }, [job.failed, recordStatus])
  // A failed job wrote no row, so the file can be sent again once its rollback has settled. The record stays running
  // until then, and the job's errors name the members the rollback left as they are.
  if (job.failed) {
    const rollingBack = recordStatus === 'running'
    return (
      <Card.Root variant='section' size='sm' gap='4' alignItems='flex-start'>
        <Icon as={ErrorIcon} boxSize='icon.xl' color='fg.error' aria-hidden />
        <Heading as='h2' textStyle='section-title'>
          {t('members.import.done.not_imported_heading', { defaultValue: 'It could not be imported' })}
        </Heading>
        <Stack gap='1' role='alert'>
          {rollingBack ? (
            <Text color='fg.muted'>
              {t('members.import.done.failed_rolling_back', {
                defaultValue:
                  'The import failed and is still being undone. Nothing is final yet: check Members again in a few minutes.',
              })}
            </Text>
          ) : keptNames ? (
            <>
              <Text color='fg.muted'>
                {t('members.import.done.failed_kept_named', {
                  defaultValue:
                    'The import failed and was rolled back, except these members. They were left as they are: each was edited after the import, is signed for in a vote, or duplicates a census voter:',
                })}
              </Text>
              {keptNames.map((name, index) => (
                <Text key={keptMembers[index]} color='fg.muted' textStyle='body-sm' className='ph-no-capture'>
                  {name}
                </Text>
              ))}
            </>
          ) : keptMembers.length > 0 ? (
            <Text color='fg.muted'>
              {t('members.import.done.failed_kept_members', {
                count: keptMembers.length,
                formattedCount: format(keptMembers.length),
                defaultValue_one:
                  'The import failed and was rolled back, except 1 member. It was left as it is: it was edited after the import, is signed for in a vote, or duplicates a census voter.',
                defaultValue_other:
                  'The import failed and was rolled back, except {{formattedCount}} members. They were left as they are: each was edited after the import, is signed for in a vote, or duplicates a census voter.',
              })}
            </Text>
          ) : (
            <Text color='fg.muted'>
              {unchangedTotal !== undefined
                ? t('members.import.done.failed_count', {
                    count: unchangedTotal,
                    formattedCount: format(unchangedTotal),
                    defaultValue_one: 'Nothing has changed: you have the same {{formattedCount}} member as before.',
                    defaultValue_other: 'Nothing has changed: you have the same {{formattedCount}} members as before.',
                  })
                : t('members.import.done.failed_nothing', { defaultValue: 'No member was added or changed.' })}
            </Text>
          )}
          {!rollingBack && (
            <Text color='fg.muted'>
              {t('members.import.done.failed_kept', {
                defaultValue: 'Your file and everything you chose are still here.',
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
          {!rollingBack && <Button onClick={onRetry}>{t('common.retry', { defaultValue: 'Try again' })}</Button>}
          <Button variant='outline' onClick={() => onNext('members')}>
            {t('members.import.done.back_to_members', { defaultValue: 'Back to members' })}
          </Button>
        </Flex>
        <Text textStyle='body-sm' color='fg.muted'>
          <Trans
            i18nKey='members.import.done.failed_help'
            defaults='If it fails again, write to us from <support>Support</support>.'
            components={{ support: <SupportLink variant='inline' /> }}
          />
        </Text>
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
    // The job reports only a percentage while it runs; the counts arrive when it ends.
    const done = Math.floor((job.progress * (result?.total ?? 0)) / 100)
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
          {result?.total !== undefined && done > 0 && (
            <Text textStyle='figure' color='fg'>
              {t('members.import.done.rows', {
                done: format(done),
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
          {undoneKept.length > 0 && (
            <Text color='fg.muted'>
              <KeptMembers count={undoneKept.length} names={undoneKeptNames} />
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
          <Button onClick={onAgain}>
            {t('members.import.undone.back', { defaultValue: 'Back to “Add members”' })}
          </Button>
          <Button variant='outline' onClick={() => onNext('members')}>
            {t('members.import.done.go_to_members', { defaultValue: 'Go to Members' })}
          </Button>
        </Flex>
      </Card.Root>
    )
  }

  // A failure group is a table: one row per file row, and an error no row could be placed on fills the last column
  const failureCard = (title: string, rows: FailedRow[], unplaced: JobError[], note?: ReactNode) => (
    <Card.Root variant='frame'>
      <Card.Header>
        <SectionHeader title={title} />
      </Card.Header>
      <Card.Body>
        {note}
        {/* ph-no-capture: names and the backend's messages quote the members' data */}
        {/* The card is the frame: the table draws only its row rules */}
        <Table.Root variant='line' size='sm' className='ph-no-capture'>
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeader w='4.5'>
                {t('members.import.done.col_row', { defaultValue: 'Row' })}
              </Table.ColumnHeader>
              <Table.ColumnHeader>
                {t('members.import.check.col_full_name', { defaultValue: 'Name and surname' })}
              </Table.ColumnHeader>
              <Table.ColumnHeader>
                {t('members.import.done.col_problem', { defaultValue: 'What happened' })}
              </Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {rows.slice(0, LISTED_FAILURES).map((row) => (
              <Table.Row key={row.tableRow}>
                <Table.Cell textStyle='figure' color='fg.muted'>
                  {row.rowNumber}
                </Table.Cell>
                <Table.Cell>{nameOf(row)}</Table.Cell>
                <Table.Cell>{row.reasons.map(describe).join(' ')}</Table.Cell>
              </Table.Row>
            ))}
            {unplaced.slice(0, LISTED_FAILURES).map((error, index) => (
              <Table.Row key={`unplaced-${index}`}>
                <Table.Cell />
                <Table.Cell />
                <Table.Cell>{describe(error)}</Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Root>
        {rows.length > LISTED_FAILURES && (
          <Text textStyle='body-sm' color='fg.muted' mt='2'>
            {t('members.import.done.more_failed', {
              count: rows.length - LISTED_FAILURES,
              defaultValue: 'And {{count}} more in the download.',
            })}
          </Text>
        )}
      </Card.Body>
    </Card.Root>
  )

  const figures = [
    {
      key: 'new',
      label: t('members.import.done.figure_new', {
        count: added,
        defaultValue_one: 'new member',
        defaultValue_other: 'new members',
      }),
      value: added,
    },
    {
      key: 'updated',
      label: t('members.import.done.figure_updated', { defaultValue: 'updated' }),
      value: updated,
    },
    {
      key: 'unchanged',
      label: t('members.import.done.figure_unchanged', { defaultValue: 'already the same' }),
      value: unchanged,
    },
    {
      key: 'review',
      label: t('members.import.done.figure_review', { defaultValue: 'to review' }),
      value: review,
    },
    {
      key: 'not_imported',
      label: t('members.import.done.figure_not_imported', { defaultValue: 'not imported' }),
      value: notImported,
    },
  ].filter((figure) => figure.value > 0)

  return (
    <Card.Root variant='section' size='sm' gap='5'>
      <Stack gap='3'>
        {batchCount + otherCount > 0 ? (
          <Icon as={WarningIcon} boxSize='icon.md' color='fg.warning' aria-hidden />
        ) : (
          <Icon as={SuccessIcon} boxSize='icon.md' color='fg.success' aria-hidden />
        )}
        <Box>
          <Heading as='h2' textStyle='section-title'>
            {t('members.import.done.done_heading', { defaultValue: 'Import done' })}
          </Heading>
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
      </Stack>

      {figures.length > 0 && (
        <StatStrip
          items={figures.map((figure) => ({ id: figure.key, value: format(figure.value), label: figure.label }))}
        />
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
              defaultValue: 'They have not been imported yet. You have {{days}} days to answer them, from Members.',
              days: REVIEW_RETENTION_DAYS,
            })}
            actions={
              <Button variant='outline' onClick={() => onNext('review')}>
                {t('members.import.done.review_now', { defaultValue: 'Review them now' })}
                <Icon as={ForwardIcon} />
              </Button>
            }
          />
        </Card.Root>
      )}

      {labels.length > 0 && (
        <Text textStyle='body-sm' color='fg.muted'>
          {t('members.import.done.labels_added', {
            list: new Intl.ListFormat(i18n.resolvedLanguage, { style: 'long', type: 'conjunction' }).format(
              labels.map((label) =>
                label.created
                  ? t('members.import.done.labels_item_new', {
                      label: label.name,
                      count: label.members,
                      formattedCount: format(label.members),
                      defaultValue_one: '“{{label}}” (new) to {{formattedCount}} member',
                      defaultValue_other: '“{{label}}” (new) to {{formattedCount}} members',
                    })
                  : t('members.import.done.labels_item', {
                      label: label.name,
                      count: label.members,
                      formattedCount: format(label.members),
                      defaultValue_one: '“{{label}}” to {{formattedCount}} member',
                      defaultValue_other: '“{{label}}” to {{formattedCount}} members',
                    })
              )
            ),
            defaultValue: 'Labels: we added {{list}}.',
          })}
        </Text>
      )}

      {batchCount > 0 &&
        failureCard(
          batchTitle,
          batchRows,
          unplacedBatch,
          <Text textStyle='body-sm' color='fg.muted' mb='2'>
            {t('members.import.done.batch_check', {
              defaultValue: 'Check the list before importing them again.',
            })}
          </Text>
        )}

      {otherCount > 0 && failureCard(failedTitle, otherRows, unplacedOther)}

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
          <Button variant={returnTo ? 'outline' : undefined} onClick={() => onNext('new_members')}>
            {t('members.import.done.show_new', {
              count: added,
              formattedCount: format(added),
              defaultValue_one: 'Show the {{formattedCount}} new member',
              defaultValue_other: 'Show the {{formattedCount}} new members',
            })}
            <Icon as={ForwardIcon} />
          </Button>
        )}
        {returnTo && (
          <Button variant='outline' onClick={() => onNext('members')}>
            {t('members.import.done.go_to_members', { defaultValue: 'Go to Members' })}
          </Button>
        )}
        {/* The undo lives in the import's view, so an import that added nobody still has a way to it */}
        {added === 0 && undoableUntil && (
          <Button variant='outline' onClick={() => onNext('import_view')}>
            {t('members.import.done.show_import', { defaultValue: 'See this import in Members' })}
          </Button>
        )}
        {labels.map((label) => (
          <Link key={label.id} asChild variant='row-action-wrap'>
            <button type='button' onClick={() => onNext('labelled', label.id)}>
              {t('members.import.done.show_labelled', {
                label: label.name,
                defaultValue: 'Show the members with “{{label}}”',
              })}
            </button>
          </Link>
        ))}
        {failures.rows.length > 0 && (
          <Link asChild variant='row-action'>
            <button type='button' onClick={downloadFailures}>
              {t('members.import.done.download_failed', {
                count: failures.rows.length,
                defaultValue_one: 'Download the row with a problem',
                defaultValue_other: 'Download the {{count}} rows with a problem',
              })}
            </button>
          </Link>
        )}
        <Link asChild variant='row-action'>
          <button type='button' onClick={onAgain}>
            {t('members.import.done.again', { defaultValue: 'Import another file' })}
          </button>
        </Link>
      </Flex>

      <ImportUndo
        record={record.data}
        undo={undo}
        hadLabels={labels.length > 0 || (record.data?.labels.length ?? 0) > 0}
        undoableUntil={undoableUntil}
      />
    </Card.Root>
  )
}
