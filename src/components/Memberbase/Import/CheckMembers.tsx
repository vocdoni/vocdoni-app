import { Grid, Icon, Stack, Table, Text, VisuallyHidden } from '@chakra-ui/react'
import { useTranslation } from 'react-i18next'
import type { Table as FileTable } from '~components/Spreadsheet/readTable'
import { ForwardIcon } from '~theme/icons'
import { MEMBER_FIELD_IDS, type MemberFieldId } from '../fields'
import type { CheckRow } from './checkPlan'
import type { MemberRecord } from './detectIssues'

type CheckMembersProps = {
  table: FileTable
  records: MemberRecord[]
  rows: CheckRow[]
  /** Names the table for screen readers */
  title: string
  labelOf: (field: string) => string
}

/** The columns after the name: they wrap to a full row below `md` */
const CONTACT_FIELDS = ['email', 'phone', 'birthDate'] as const satisfies readonly MemberFieldId[]

const displayName = (record: MemberRecord) => [record.name, record.surname].filter(Boolean).join(' ')

/** The members of the file that are new or already the same: their own values, as the file has them */
export const NewMembers = ({ table, records, rows, title, labelOf }: CheckMembersProps) => {
  const { t } = useTranslation()
  const missing = {
    email: t('members.import.check.no_email', { defaultValue: 'No email' }),
    phone: t('members.import.check.no_mobile', { defaultValue: 'No mobile' }),
    birthDate: t('members.import.check.no_birth_date', { defaultValue: 'No birth date' }),
  }

  // ph-no-capture: the rows are the members' own data
  return (
    <Table.Root variant='outline' size='sm' className='ph-no-capture' display={{ base: 'block', md: 'table' }}>
      <VisuallyHidden as='caption'>{title}</VisuallyHidden>
      <Table.Header display={{ base: 'none', md: 'table-header-group' }}>
        <Table.Row>
          <Table.ColumnHeader w='4.5'>
            {t('members.import.check.col_number', { defaultValue: 'No.' })}
          </Table.ColumnHeader>
          <Table.ColumnHeader>{t('members.import.check.col_member', { defaultValue: 'Member' })}</Table.ColumnHeader>
          <Table.ColumnHeader>{labelOf('email')}</Table.ColumnHeader>
          <Table.ColumnHeader>{labelOf('phone')}</Table.ColumnHeader>
          <Table.ColumnHeader>{labelOf('birthDate')}</Table.ColumnHeader>
        </Table.Row>
      </Table.Header>
      <Table.Body display={{ base: 'block', md: 'table-row-group' }}>
        {rows.map(({ row }) => {
          const record = records[row]
          return (
            <Table.Row
              key={row}
              display={{ base: 'grid', md: 'table-row' }}
              gridTemplateColumns='auto minmax(0, 1fr)'
              columnGap='2'
              py={{ base: '2', md: '0' }}
            >
              <Table.Cell textStyle='figure' color='fg.muted'>
                {table.rowNumbers[row]}
              </Table.Cell>
              <Table.Cell>
                <Text textStyle='body-strong' truncate>
                  {displayName(record) || t('members.import.check.no_name', { defaultValue: 'No name' })}
                </Text>
              </Table.Cell>
              {CONTACT_FIELDS.map((field) => {
                const value = record[field]
                return (
                  <Table.Cell key={field} gridColumn={{ base: '1 / -1', md: 'auto' }}>
                    <Text
                      textStyle={field === 'birthDate' ? 'figure' : 'body-sm'}
                      color={value ? 'fg.muted' : 'fg.subtle'}
                      truncate
                    >
                      {value || missing[field]}
                    </Text>
                  </Table.Cell>
                )
              })}
            </Table.Row>
          )
        })}
      </Table.Body>
    </Table.Root>
  )
}

/** The members of the file that change: the stored value struck through, the file's value beside it */
export const ChangedMembers = ({ table, records, rows, title, labelOf }: CheckMembersProps) => {
  const { t } = useTranslation()

  return (
    <Table.Root variant='outline' size='sm' className='ph-no-capture' display={{ base: 'block', md: 'table' }}>
      <VisuallyHidden as='caption'>{title}</VisuallyHidden>
      <Table.Header display={{ base: 'none', md: 'table-header-group' }}>
        <Table.Row>
          <Table.ColumnHeader w='4.5'>
            {t('members.import.check.col_number', { defaultValue: 'No.' })}
          </Table.ColumnHeader>
          <Table.ColumnHeader>{t('members.import.check.col_member', { defaultValue: 'Member' })}</Table.ColumnHeader>
          <Table.ColumnHeader>{t('members.import.check.col_changes', { defaultValue: 'Changes' })}</Table.ColumnHeader>
        </Table.Row>
      </Table.Header>
      <Table.Body display={{ base: 'block', md: 'table-row-group' }}>
        {rows.map(({ row, verdict }) => {
          const record = records[row]
          return (
            <Table.Row
              key={row}
              display={{ base: 'grid', md: 'table-row' }}
              gridTemplateColumns='auto minmax(0, 1fr)'
              columnGap='2'
              py={{ base: '2', md: '0' }}
            >
              <Table.Cell textStyle='figure' color='fg.muted'>
                {table.rowNumbers[row]}
              </Table.Cell>
              <Table.Cell>
                <Text textStyle='body-strong' truncate>
                  {displayName(record) || t('members.import.check.no_name', { defaultValue: 'No name' })}
                </Text>
              </Table.Cell>
              <Table.Cell gridColumn={{ base: '1 / -1', md: 'auto' }}>
                <Stack as='ul' gap='1'>
                  {(verdict.changes ?? [])
                    .filter((change) => (MEMBER_FIELD_IDS as readonly string[]).includes(change.field))
                    .map((change) => {
                      const label = labelOf(change.field)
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
                          <Text textStyle='caption' color='fg.subtle' truncate>
                            {label}
                          </Text>
                          {change.from ? (
                            <Text as='del' textStyle='body-sm' color='fg.subtle' truncate>
                              <VisuallyHidden>{was}: </VisuallyHidden>
                              {change.from}
                            </Text>
                          ) : (
                            <Text textStyle='body-sm' color='fg.subtle' truncate>
                              <VisuallyHidden>{was}: </VisuallyHidden>
                              {t('members.import.check.empty', { defaultValue: 'Empty' })}
                            </Text>
                          )}
                          <Icon as={ForwardIcon} color='fg.faint' aria-hidden />
                          <Text textStyle='body-strong' truncate>
                            <VisuallyHidden>{now}: </VisuallyHidden>
                            {records[row][change.field as MemberFieldId] ?? ''}
                          </Text>
                        </Grid>
                      )
                    })}
                </Stack>
              </Table.Cell>
            </Table.Row>
          )
        })}
      </Table.Body>
    </Table.Root>
  )
}
