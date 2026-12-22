import { Card, Icon, Stack, Text } from '@chakra-ui/react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { Table } from '~components/Spreadsheet/readTable'
import { SpreadsheetIcon } from '~theme/icons'

type FileSummaryProps = { table: Table; action: ReactNode }

/** The file being imported: its name, how many rows and columns it has, and one action. */
export const FileSummary = ({ table, action }: FileSummaryProps) => {
  const { t, i18n } = useTranslation()
  const rows = table.rows.length

  return (
    <Card.Root variant='section' size='sm' flexDirection='row' alignItems='center' gap='3' flexWrap='wrap'>
      <Icon as={SpreadsheetIcon} color='fg.muted' aria-hidden />
      <Stack gap='0.5' flex='1' minW='40'>
        {/* ph-no-capture: the file name can be personal */}
        <Text textStyle='body-strong' truncate className='ph-no-capture'>
          {table.fileName}
        </Text>
        <Text textStyle='body-sm' color='fg.muted'>
          {t('members.import.upload.summary', {
            count: rows,
            formattedCount: rows.toLocaleString(i18n.resolvedLanguage),
            columns: table.header.length,
            defaultValue_one: '{{formattedCount}} row with a member · {{columns}} columns',
            defaultValue_other: '{{formattedCount}} rows with members · {{columns}} columns',
          })}
        </Text>
      </Stack>
      {action}
    </Card.Root>
  )
}
