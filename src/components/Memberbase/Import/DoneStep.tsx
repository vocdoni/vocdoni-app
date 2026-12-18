import { Box, Button, Card, Flex, Heading, Icon, Link, List, Progress, Stack, Text } from '@chakra-ui/react'
import { useEffect, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { DownloadFileIcon, ErrorIcon, ForwardIcon, SparklesIcon, SuccessIcon, WarningIcon } from '~theme/icons'
import type { Table } from '~components/Spreadsheet/readTable'
import { SectionHeader } from '~components/ui/SectionHeader'
import { AnalyticsEvents, trackAnalyticsEvent } from '~utils/analytics'
import { csvDialect, downloadTextFile, toCsv } from '~utils/csv'
import { type FailedRow, type JobError, failedRowsSheet, mapFailedRows } from './failedRows'
import type { ColumnTarget } from './autoMatch'
import type { MemberRecord } from './detectIssues'
import type { DroppedContact } from './payload'
import type { ReceiptItem } from './receipt'
import type { ReturnToKind } from './returnTo'
import { useImportJob } from './useImportJob'

/** How many failed rows the receipt lists before pointing to the download */
const LISTED_FAILURES = 10

export type NextAction = 'create_vote' | 'return' | 'members'

type DoneStepProps = {
  jobId: string | null
  table: Table
  targets: ColumnTarget[]
  records: MemberRecord[]
  /** How many members were sent */
  sent: number
  sourceRows: number[]
  /** Contacts left out before sending: listed with the job's errors, since the member was imported without them */
  dropped: DroppedContact[]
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
  table,
  targets,
  records,
  sent,
  sourceRows,
  dropped,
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
  // Without a job the members were added as the request returned
  const completed = !jobId || job.completed
  const added = jobId ? (job.data?.result?.added ?? 0) : sent
  const failures = useMemo(
    () => mapFailedRows(job.errors, sourceRows, table, dropped),
    [job.errors, sourceRows, table, dropped]
  )

  useEffect(() => {
    if (completed || job.failed) onSettled()
  }, [completed, job.failed, onSettled])

  const addedText = t('members.import.done.added', {
    count: added,
    formattedCount: format(added),
    defaultValue_one: '{{formattedCount}} member added',
    defaultValue_other: '{{formattedCount}} members added',
  })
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
      [addedText, batchCount > 0 ? batchTitle : '', otherCount > 0 ? failedTitle : ''].filter(Boolean).join('. ')
    )
  }, [completed, addedText, batchCount, batchTitle, otherCount, failedTitle, onAnnounce])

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

  // A retry sends the whole file again: only safe when the failed job added no row. The backend
  // leaves `added` out when it is 0, so a missing count is none
  if (job.failed && (job.data?.result?.added ?? 0) > 0) {
    // Some rows are in: a retry would add them again, so the copy only asks to check the list
    return (
      <Card.Root variant='section' size='sm' gap='4' alignItems='flex-start'>
        <Icon as={ErrorIcon} boxSize='icon.xl' color='fg.error' aria-hidden />
        <Heading as='h2' textStyle='section-title'>
          {t('members.import.done.partial_heading', { defaultValue: 'The import stopped before it finished' })}
        </Heading>
        <Text role='alert' color='fg.muted'>
          {t('members.import.done.partial', {
            defaultValue: 'Some members may already have been added. Check the list before importing this file again.',
          })}
        </Text>
        <Flex gap='3' wrap='wrap' align='center'>
          <Button onClick={() => onNext('members')}>
            {t('members.import.done.go_to_members', { defaultValue: 'Go to Members' })}
            <Icon as={ForwardIcon} />
          </Button>
          <Link asChild variant='row-action'>
            <button type='button' onClick={onAgain}>
              {t('members.import.done.again', { defaultValue: 'Import another file' })}
            </button>
          </Link>
        </Flex>
      </Card.Root>
    )
  }

  if (job.failed) {
    return (
      <Card.Root variant='section' size='sm' gap='4' alignItems='flex-start'>
        <Icon as={ErrorIcon} boxSize='icon.xl' color='fg.error' aria-hidden />
        <Heading as='h2' textStyle='section-title'>
          {t('members.import.done.failed_heading', { defaultValue: 'The import could not finish' })}
        </Heading>
        <Text role='alert' color='fg.muted'>
          {t('members.import.done.job_failed', {
            defaultValue: 'The import didn’t finish. Try again, or talk to us if it keeps happening.',
          })}
        </Text>
        <Flex gap='3' wrap='wrap'>
          <Button onClick={onRetry}>{t('members.import.done.retry', { defaultValue: 'Try again' })}</Button>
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
                // The bar's share of the rows, failed ones included: the count reaches the total with the bar
                done: format(Math.round((job.progress / 100) * result.total)),
                total: format(result.total),
                defaultValue: 'Row {{done}} of {{total}}',
              })}
            </Text>
          )}
          <Text textStyle='body-sm' color='fg.muted'>
            <Text as='strong' textStyle='body-strong' color='fg'>
              {t('members.import.done.leave_title', { defaultValue: 'You can leave this page or close it.' })}
            </Text>{' '}
            {t('members.import.done.leave', {
              defaultValue:
                'The import carries on by itself. When you come back you will see how it went, here and in Members. We also email you when it ends.',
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

  return (
    <Stack gap='5'>
      <Flex align='center' gap='3'>
        <Icon as={SuccessIcon} boxSize='icon.xl' color='fg.success' aria-hidden />
        <Box>
          <Heading as='h2' textStyle='section-title'>
            {addedText}
          </Heading>
          {/* ph-no-capture: the file name can be personal */}
          <Text textStyle='body-sm' color='fg.muted' className='ph-no-capture'>
            {t('members.import.done.from_file', { file: table.fileName, defaultValue: 'From {{file}}' })}
          </Text>
        </Box>
      </Flex>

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
          <Button onClick={() => onNext('members')}>
            {t('members.import.done.go_to_members', { defaultValue: 'Go to Members' })}
            <Icon as={ForwardIcon} />
          </Button>
        )}
        <Button variant='outline' onClick={() => onNext('create_vote')}>
          {t('members.import.done.create_vote', { defaultValue: 'Create a vote with everyone' })}
        </Button>
        {returnTo && (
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
    </Stack>
  )
}
