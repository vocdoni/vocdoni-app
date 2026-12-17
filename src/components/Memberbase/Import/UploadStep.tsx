import {
  AlertRoot as Alert,
  AlertDescription,
  AlertIndicator,
  Button,
  Card,
  Flex,
  Grid,
  Icon,
  Separator,
  Stack,
  Text,
} from '@chakra-ui/react'
import { useCallback, useState } from 'react'
import { type FileRejection, useDropzone } from 'react-dropzone'
import { useTranslation } from 'react-i18next'
import { generatePath, Link as RouterLink } from 'react-router'
import { AddIcon, AddUserIcon, CalendarIcon, DownloadFileIcon, LockIcon, SpreadsheetIcon } from '~theme/icons'
import { dropRejectionMessage, useLatestDrop } from '~components/Layout/dropzone'
import Uploader from '~components/Layout/Uploader'
import { BookerModalButton } from '~components/Dashboard/Booker'
import ErrorFileTooBig from '~components/Spreadsheet/errors/ErrorFileTooBig'
import ErrorMissingData from '~components/Spreadsheet/errors/ErrorMissingData'
import ErrorMissingHeader from '~components/Spreadsheet/errors/ErrorMissingHeader'
import { MAX_SHEET_ROWS } from '~components/Spreadsheet/readLimits'
import { MAX_FILE_BYTES, readTable, SPREADSHEET_ACCEPT, type Table } from '~components/Spreadsheet/readTable'
import { SectionHeader } from '~components/ui/SectionHeader'
import { MaxMembersPerOrg } from '~constants'
import { Routes } from '~routes'
import { useMembersCount } from '~queries/members'
import { AnalyticsEvents, trackAnalyticsEvent } from '~utils/analytics'
import { csvDialect, downloadBlob } from '~utils/csv'
import { quantity } from '~utils/numbers'
import { useMemberFields } from '../fields'
import { isKnownHeader } from './autoMatch'
import type { TemplateFormat } from './template'

/** Above this many people, a call with our team is offered */
export const LARGE_FILE_ROWS = 2000

/** Downloads the member template in the admin's language. */
const useDownloadTemplate = () => {
  const fields = useMemberFields()
  const { i18n } = useTranslation()
  return useCallback(
    async (format: TemplateFormat) => {
      // Loaded on the click: the xlsx writer stays out of the wizard until a template is asked for
      const { TEMPLATE_FILE_NAMES, templateBlob, templateRows } = await import('./template')
      const blob = templateBlob(format, templateRows(fields), csvDialect(i18n.language))
      downloadBlob(blob, TEMPLATE_FILE_NAMES[format])
      trackAnalyticsEvent({ name: AnalyticsEvents.MembersTemplateDownloaded, props: { format, surface: 'import' } })
    },
    [fields, i18n]
  )
}

type UploadStepProps = {
  table?: Table
  onTable: (table: Table) => void
  onContinue: () => void
}

export const UploadStep = ({ table, onTable, onContinue }: UploadStepProps) => {
  const { t, i18n } = useTranslation()
  const [error, setError] = useState<string>()
  const downloadTemplate = useDownloadTemplate()
  const { total } = useMembersCount()
  const existingMembers = total ?? 0
  // A slow read of an earlier drop must not replace a newer one, nor write after the page is left
  const { busy: reading, start, isLatest, finish } = useLatestDrop()

  const untitledColumn = useCallback(
    (letter: string) => t('members.import.upload.untitled_column', { letter, defaultValue: 'Column {{letter}}' }),
    [t]
  )

  const onDrop = useCallback(
    async (accepted: File[], rejections: FileRejection[] = []) => {
      const [file] = accepted
      if (!file && !rejections.length) return
      const rejected = dropRejectionMessage(
        t,
        accepted,
        rejections,
        t('members.import.upload.invalid_type', {
          defaultValue: 'Wrong file format. It must be a CSV, XLS, XLSX or ODS file.',
        })
      )
      const drop = start(!rejected)
      setError(rejected)
      if (rejected) return
      try {
        const next = await readTable(file, { isKnownHeader, untitledColumn })
        if (!isLatest(drop)) return
        // Every organization holds at most 50,000 members, the ones it has included
        const totalRows = existingMembers + next.rows.length
        if (totalRows > MaxMembersPerOrg) {
          setError(
            t('uploader.csv_row_limit_exceeded', {
              count: totalRows,
              max: quantity(MaxMembersPerOrg),
              defaultValue:
                'It would go over {{max}} members: the file and your list add up to {{count}}. To go over {{max}}, talk to the Vocdoni team first, from Help.',
            })
          )
          return
        }
        onTable(next)
      } catch (e) {
        if (!isLatest(drop)) return
        console.error('could not read the member file:', e)
        if (e instanceof ErrorMissingData)
          setError(
            t('members.import.upload.no_rows', {
              defaultValue:
                'There is only the row with the column names and no member under it. Check that you exported the whole list.',
            })
          )
        else if (e instanceof ErrorFileTooBig)
          setError(
            e.limit === 'bytes'
              ? t('members.import.upload.too_big', {
                  defaultValue:
                    'This file is bigger than {{size}} MB. Split it into smaller files and import each one.',
                  size: MAX_FILE_BYTES / 1024 / 1024,
                })
              : t('members.import.upload.too_many_rows', {
                  defaultValue:
                    'This file has more than {{rows}} rows. Split it into smaller files and import each one.',
                  rows: MAX_SHEET_ROWS.toLocaleString(i18n.resolvedLanguage),
                })
          )
        else if (e instanceof ErrorMissingHeader)
          setError(t('members.import.upload.empty', { defaultValue: 'This file looks empty.' }))
        else
          setError(
            t('members.import.upload.read_failed', {
              defaultValue: 'We couldn’t read this file. Check that it’s a spreadsheet or a CSV and try again.',
            })
          )
      } finally {
        finish(drop)
      }
    },
    [onTable, t, i18n, untitledColumn, existingMembers, start, isLatest, finish]
  )

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    multiple: false,
    accept: SPREADSHEET_ACCEPT,
  })

  const large = Boolean(table && table.rows.length > LARGE_FILE_ROWS)

  const rows = table?.rows.length ?? 0
  const membersPath = generatePath(Routes.dashboard.memberbase.members, { page: '1' })

  return (
    <Grid templateColumns={{ base: '1fr', lg: 'minmax(0, 2fr) minmax(0, 1fr)' }} gap='6' alignItems='start'>
      <Card.Root variant='section' size='sm' gap='4'>
        <SectionHeader
          title={t('members.import.upload.title', { defaultValue: 'Import a file' })}
          description={t('members.import.upload.intro', {
            defaultValue: 'Import your list of members. In the next step you will say what is in each column.',
          })}
        />
        <Uploader
          getRootProps={getRootProps}
          getInputProps={getInputProps}
          isDragActive={isDragActive}
          loading={reading}
          formats={['CSV', 'XLS', 'XLSX', 'ODS']}
        />
        {error && (
          <Alert role='alert' status='error' layout='compact'>
            <AlertIndicator />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {table && !reading && (
          <Card.Root variant='section' size='sm' flexDirection='row' alignItems='center' gap='3'>
            <Icon as={SpreadsheetIcon} boxSize='icon.sm' color='fg.muted' aria-hidden />
            <Stack gap='0.5' flex='1' minW='0'>
              {/* ph-no-capture: the file name can be personal */}
              <Text textStyle='body-strong' truncate className='ph-no-capture'>
                {table.fileName}
              </Text>
              <Text textStyle='body-sm' color='fg.muted'>
                {t('members.import.upload.summary', {
                  count: rows,
                  formattedCount: rows.toLocaleString(i18n.resolvedLanguage),
                  columns: table.header.length,
                  defaultValue_one: '{{formattedCount}} person · {{columns}} columns',
                  defaultValue_other: '{{formattedCount}} people · {{columns}} columns',
                })}
              </Text>
            </Stack>
            <Button onClick={onContinue}>{t('members.import.continue', { defaultValue: 'Continue' })}</Button>
          </Card.Root>
        )}

        {large && (
          <Card.Root
            variant='section'
            size='sm'
            flexDirection={{ base: 'column', md: 'row' }}
            alignItems='center'
            gap='3'
          >
            <Text textStyle='body-sm' flex='1'>
              {t('members.import.upload.large_file', {
                defaultValue: 'Big file? We can import it with you on a 20-min call.',
              })}
            </Text>
            <BookerModalButton
              trigger={
                <Button variant='outline' size='sm'>
                  <Icon as={CalendarIcon} />
                  {t('members.import.upload.book_call', { defaultValue: 'Book a call' })}
                </Button>
              }
            />
          </Card.Root>
        )}

        <Flex align='center' gap='2'>
          <Icon as={LockIcon} boxSize='icon.sm' color='fg.muted' flexShrink={0} aria-hidden />
          <Text textStyle='body-sm' color='fg.muted'>
            {t('members.import.privacy', {
              defaultValue: 'Your file is read in your browser. Only the columns you keep are sent.',
            })}
          </Text>
        </Flex>
        <Separator />
        <Flex align='center' gap='3' flexWrap='wrap'>
          <Text textStyle='body-sm' color='fg.muted' flex='1' minW='48'>
            {t('members.import.upload.template_hint', {
              defaultValue: 'No file yet? Download the template, fill it in and come back.',
            })}
          </Text>
          <Flex gap='2' wrap='wrap'>
            <Button size='sm' variant='outline' onClick={() => downloadTemplate('xlsx')}>
              <Icon as={DownloadFileIcon} />
              {t('members.import.upload.template_xlsx', { defaultValue: 'Excel (.xlsx)' })}
            </Button>
            <Button size='sm' variant='outline' onClick={() => downloadTemplate('csv')}>
              <Icon as={DownloadFileIcon} />
              {t('members.import.upload.template_csv', { defaultValue: 'CSV (.csv)' })}
            </Button>
          </Flex>
        </Flex>
      </Card.Root>

      <Card.Root variant='section' size='sm' gap='3' alignItems='flex-start'>
        <Icon as={AddUserIcon} boxSize='icon.lg' color='fg.subtle' aria-hidden />
        <SectionHeader
          title={t('members.import.one.title', { defaultValue: 'Add one member' })}
          description={t('members.import.one.description', {
            defaultValue: 'For signing someone up at the desk: you type their details and they are on the list.',
          })}
        />
        <Button asChild variant='outline'>
          <RouterLink to={membersPath} state={{ addMember: true }}>
            <Icon as={AddIcon} />
            {t('members.add.one', { defaultValue: 'Add one member by hand' })}
          </RouterLink>
        </Button>
      </Card.Root>
    </Grid>
  )
}
