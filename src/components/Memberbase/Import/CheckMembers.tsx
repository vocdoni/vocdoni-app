import { Grid, Icon, Stack, Table, Text, VisuallyHidden } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import type { Table as FileTable } from '~components/Spreadsheet/readTable'
import { ForwardIcon } from '~theme/icons'
import { MEMBER_FIELD_IDS, type MemberFieldId } from '../fields'
import type { ColumnTarget } from './autoMatch'
import type { CheckRow } from './checkPlan'
import type { MemberRecord } from './detectIssues'
import { extraKeys } from './payload'
import { type PreviewField, nameColumn } from './previewColumns'

type CheckMembersProps = {
  table: FileTable
  records: MemberRecord[]
  rows: CheckRow[]
  /** Names the table for screen readers */
  title: string
  labelOf: (field: string) => string
  /** The columns, in display order: the fields the rows imported here have a value for */
  fields: PreviewField[]
  /** The changed group reads the file's value of an extra column from them */
  targets: ColumnTarget[]
}

/** Below `md` these cells share the first line of a row; the contact cells take a line each */
const FIRST_LINE_FIELDS: readonly PreviewField[] = ['memberNumber', 'name', 'surname']

/** The check cannot compare a mobile or a password (they are stored hashed), so no change is shown for them */
const CHANGE_FIELD_IDS = MEMBER_FIELD_IDS.filter((field) => field !== 'phone' && field !== 'password')
/** The upsert writes extra columns under `other`, so their changes are keyed `other.<column key>` */
const OTHER_PREFIX = 'other.'

const displayName = (record: MemberRecord) => [record.name, record.surname].filter(Boolean).join(' ')

/** The members of the file that are new or already the same: their own values, as the file has them */
export const NewMembers = ({ table, records, rows, title, labelOf, fields }: CheckMembersProps) => {
  const { t } = useTranslation()
  const missing = {
    email: t('members.import.check.no_email', { defaultValue: 'No email' }),
    phone: t('members.import.check.no_mobile', { defaultValue: 'No mobile' }),
    birthDate: t('members.import.check.no_birth_date', { defaultValue: 'No birth date' }),
  }
  const numberTitle = t('members.import.check.col_number', { defaultValue: 'No.' })

  // ph-no-capture: the rows are the members' own data
  // Below `md` the first two cells share the first line, every other cell takes a row of its own
  return (
    <Table.Root variant='outline' size='sm' className='ph-no-capture' display={{ base: 'block', md: 'table' }}>
      <VisuallyHidden as='caption'>{title}</VisuallyHidden>
      <Table.Header display={{ base: 'none', md: 'table-header-group' }}>
        <Table.Row>
          {fields.map((field) => (
            <Table.ColumnHeader key={field} w={field === 'memberNumber' ? '4.5' : undefined}>
              {field === 'memberNumber' ? numberTitle : labelOf(field)}
            </Table.ColumnHeader>
          ))}
        </Table.Row>
      </Table.Header>
      <Table.Body display={{ base: 'block', md: 'table-row-group' }}>
        {rows.map(({ row }) => {
          const record = records[row]
          return (
            <Table.Row
              key={row}
              display={{ base: 'grid', md: 'table-row' }}
              gridTemplateColumns='auto auto minmax(0, 1fr)'
              columnGap='2'
              py={{ base: '2', md: '0' }}
            >
              {fields.map((field) => (
                <Table.Cell
                  key={field}
                  gridColumn={FIRST_LINE_FIELDS.includes(field) ? undefined : { base: '1 / -1', md: 'auto' }}
                >
                  {field === 'memberNumber' && (
                    <Text textStyle='figure' color='fg.muted'>
                      {record.memberNumber}
                    </Text>
                  )}
                  {(field === 'name' || field === 'surname') && (
                    <Text textStyle='body-strong' truncate>
                      {record[field]}
                    </Text>
                  )}
                  {(field === 'email' || field === 'phone' || field === 'birthDate') && (
                    <Text
                      textStyle={field === 'birthDate' ? 'figure' : 'body-sm'}
                      color={record[field] ? 'fg.muted' : 'fg.subtle'}
                      truncate
                    >
                      {record[field] || missing[field]}
                    </Text>
                  )}
                </Table.Cell>
              ))}
            </Table.Row>
          )
        })}
      </Table.Body>
    </Table.Root>
  )
}

/** The members of the file that change: the stored value struck through, the file's value beside it */
export const ChangedMembers = ({ table, records, rows, title, labelOf, fields, targets }: CheckMembersProps) => {
  const { t } = useTranslation()
  const columnOf = new Map(Array.from(extraKeys(table.header, targets), ([column, key]) => [key, column] as const))
  const numberTitle = t('members.import.check.col_number', { defaultValue: 'No.' })
  const hasName = fields.includes('name') || fields.includes('surname')
  const nameTitle = {
    name: labelOf('name'),
    surname: labelOf('surname'),
    full: t('members.import.check.col_full_name', { defaultValue: 'Name and surname' }),
  }[nameColumn(fields)]

  return (
    <Table.Root variant='outline' size='sm' className='ph-no-capture' display={{ base: 'block', md: 'table' }}>
      <VisuallyHidden as='caption'>{title}</VisuallyHidden>
      <Table.Header display={{ base: 'none', md: 'table-header-group' }}>
        <Table.Row>
          {fields.includes('memberNumber') && <Table.ColumnHeader w='4.5'>{numberTitle}</Table.ColumnHeader>}
          {hasName && <Table.ColumnHeader>{nameTitle}</Table.ColumnHeader>}
          <Table.ColumnHeader>{t('members.import.check.col_changes', { defaultValue: 'Changes' })}</Table.ColumnHeader>
        </Table.Row>
      </Table.Header>
      <Table.Body display={{ base: 'block', md: 'table-row-group' }}>
        {rows.map(({ row, verdict }) => {
          const record = records[row]
          const lines = (verdict.changes ?? []).flatMap((change) => {
            if (!change.field.startsWith(OTHER_PREFIX)) {
              if (!(CHANGE_FIELD_IDS as readonly string[]).includes(change.field)) return []
              const now = records[row][change.field as MemberFieldId] ?? ''
              return [{ change, label: labelOf(change.field), now }]
            }
            const key = change.field.slice(OTHER_PREFIX.length)
            const column = columnOf.get(key)
            return column === undefined ? [] : [{ change, label: key, now: table.rows[row][column] ?? '' }]
          })
          const uncompared = verdict.uncompared ?? []
          return (
            <Table.Row
              key={row}
              display={{ base: 'grid', md: 'table-row' }}
              gridTemplateColumns='auto minmax(0, 1fr)'
              columnGap='2'
              py={{ base: '2', md: '0' }}
            >
              {fields.includes('memberNumber') && (
                <Table.Cell textStyle='figure' color='fg.muted'>
                  {record.memberNumber}
                </Table.Cell>
              )}
              {hasName && (
                <Table.Cell>
                  <Text textStyle='body-strong' truncate>
                    {displayName(record) || t('members.import.check.no_name', { defaultValue: 'No name' })}
                  </Text>
                </Table.Cell>
              )}
              <Table.Cell gridColumn={{ base: '1 / -1', md: 'auto' }}>
                <Stack as='ul' gap='1'>
                  {lines.map(({ change, label, now: value }) => {
                    const was = t('members.import.check.was', { defaultValue: 'was' })
                    const now = t('members.import.check.now', { defaultValue: 'now' })
                    return (
                      <Grid
                        as='li'
                        key={change.field}
                        templateColumns='minmax(0, 1fr) minmax(0, 2fr) auto minmax(0, 2fr)'
                        gap='2'
                        alignItems='center'
                      >
                        <Text textStyle='caption' color='fg.subtle' overflowWrap='anywhere'>
                          {label}
                        </Text>
                        {change.from ? (
                          <Text as='del' textStyle='body-sm' color='fg.subtle' overflowWrap='anywhere'>
                            <VisuallyHidden>{was}: </VisuallyHidden>
                            {change.from}
                          </Text>
                        ) : (
                          <Text textStyle='body-sm' color='fg.subtle' overflowWrap='anywhere'>
                            <VisuallyHidden>{was}: </VisuallyHidden>
                            {t('members.import.check.empty', { defaultValue: 'Empty' })}
                          </Text>
                        )}
                        <Icon as={ForwardIcon} color='fg.faint' aria-hidden />
                        <Text textStyle='body-strong' overflowWrap='anywhere'>
                          <VisuallyHidden>{now}: </VisuallyHidden>
                          {value}
                        </Text>
                      </Grid>
                    )
                  })}
                  {uncompared.map((field) => (
                    <Grid
                      as='li'
                      key={`uncompared.${field}`}
                      templateColumns='minmax(0, 1fr) minmax(0, 2fr) auto minmax(0, 2fr)'
                      gap='2'
                      alignItems='center'
                    >
                      <Text textStyle='caption' color='fg.subtle' overflowWrap='anywhere'>
                        {labelOf(field)}
                      </Text>
                      <Text textStyle='body-sm' color='fg.subtle' gridColumn='2 / -1'>
                        {t('members.import.check.uncompared_change', {
                          defaultValue: 'Can’t be compared before importing',
                        })}
                      </Text>
                    </Grid>
                  ))}
                  {lines.length + uncompared.length === 0 && (
                    <Text as='li' textStyle='body-sm' color='fg.muted'>
                      {t('members.import.check.change_hidden', {
                        defaultValue: 'A detail that is not shown here changes.',
                      })}
                    </Text>
                  )}
                </Stack>
              </Table.Cell>
            </Table.Row>
          )
        })}
      </Table.Body>
    </Table.Root>
  )
}
