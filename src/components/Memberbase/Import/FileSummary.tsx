import { Button, Card, Flex, Grid, Icon, RadioCard, Stack, Text } from '@chakra-ui/react'
import { type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Table } from '~components/Spreadsheet/readTable'
import { SpreadsheetIcon } from '~theme/icons'

/** How many of the file's first non-blank rows are offered as the header */
const HEADER_CHOICES = 6
/** How many cells of each row are shown, to tell the header row from a title */
const HEADER_CELLS = 5

type HeaderRowProps = {
  /** Why the last pick failed, when it did */
  error?: string
  /** Whether the row was taken as the header */
  onPick: (headerRowNumber: number) => boolean
}

/** The rows offered as the header: the first non-blank ones, plus the current header whatever its place. */
const headerChoices = (table: Table) => {
  const rows = table.grid.map((row, index) => ({ number: table.gridFirstRowNumber + index, row }))
  const filled = rows.filter(({ row }) => row.some((cell) => cell.trim() !== '')).slice(0, HEADER_CHOICES)
  if (filled.some(({ number }) => number === table.headerRowNumber)) return filled
  const header = rows.find(({ number }) => number === table.headerRowNumber)
  return header ? [...filled, header].sort((a, b) => a.number - b.number) : filled
}

/** The first rows of the file, to mark the one with the column names. */
const HeaderRowPicker = ({ table, error, onPick }: HeaderRowProps & { table: Table }) => {
  const { t } = useTranslation()
  const choices = headerChoices(table)
  // A refused pick leaves the value as it was, which the group does not show again: it is remounted
  const [refusals, setRefusals] = useState(0)

  return (
    <Card.Root variant='section' size='sm'>
      <Stack gap='3'>
        <Text textStyle='body-sm' color='fg.muted'>
          {t('members.import.header.intro', {
            row: table.autoHeaderRowNumber,
            defaultValue:
              'Mark the row that holds the column names. We chose row {{row}} because it is the first row with names in its columns. Anything above the row you mark is not counted.',
          })}
        </Text>
        <RadioCard.Root
          aria-label={t('members.import.header.label', { defaultValue: 'Row with the column names' })}
          key={refusals}
          size='sm'
          value={String(table.headerRowNumber)}
          onValueChange={({ value }) => {
            if (value && Number(value) !== table.headerRowNumber && !onPick(Number(value))) setRefusals(refusals + 1)
          }}
        >
          <Stack gap='2'>
            {choices.map(({ number, row }) => {
              const tag =
                number === table.headerRowNumber
                  ? t('members.import.header.names', { defaultValue: 'Column names' })
                  : number < table.headerRowNumber
                    ? t('members.import.header.not_counted', { defaultValue: 'Not counted' })
                    : undefined
              return (
                <RadioCard.Item key={number} value={String(number)}>
                  <RadioCard.ItemHiddenInput />
                  <RadioCard.ItemControl>
                    <RadioCard.ItemIndicator />
                    <RadioCard.ItemContent>
                      <Flex align='center' gap='3'>
                        <Text textStyle='figure' color='fg.muted' flexShrink={0}>
                          {t('members.import.header.row', { number, defaultValue: 'Row {{number}}' })}
                        </Text>
                        {/* ph-no-capture: the cells are the members' own data */}
                        <Grid
                          templateColumns={`repeat(${HEADER_CELLS}, minmax(0, 1fr))`}
                          gap='3'
                          flex='1'
                          minW='0'
                          className='ph-no-capture'
                        >
                          {Array.from({ length: HEADER_CELLS }, (_, column) => {
                            const cell = row[column]?.trim()
                            return cell ? (
                              <Text key={column} textStyle='body-sm' truncate>
                                {cell}
                              </Text>
                            ) : (
                              <Text key={column} textStyle='body-sm' color='fg.subtle'>
                                {t('members.import.header.empty', { defaultValue: 'empty' })}
                              </Text>
                            )
                          })}
                        </Grid>
                        {tag && (
                          <Text textStyle='caption' color='fg.subtle' flexShrink={0}>
                            {tag}
                          </Text>
                        )}
                      </Flex>
                    </RadioCard.ItemContent>
                  </RadioCard.ItemControl>
                </RadioCard.Item>
              )
            })}
          </Stack>
        </RadioCard.Root>
        {error && (
          <Text role='alert' textStyle='body-sm' color='fg.error'>
            {error}
          </Text>
        )}
      </Stack>
    </Card.Root>
  )
}

type FileSummaryProps = {
  table: Table
  action: ReactNode
  /** On the columns step: the header row can be changed */
  headerRow?: HeaderRowProps
  /** When the columns were all recognised and the step skipped: the way back to them */
  skipped?: { onReview: () => void }
}

/** The file being imported: its name, how many rows and columns it has, and its actions. */
export const FileSummary = ({ table, action, headerRow, skipped }: FileSummaryProps) => {
  const { t, i18n } = useTranslation()
  const [choosingRow, setChoosingRow] = useState(false)
  const rows = table.rows.length

  return (
    <Stack gap='3'>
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
          {skipped && (
            <Text textStyle='body-sm' color='fg.success'>
              {t('members.import.header.skipped', {
                count: table.header.length,
                defaultValue_one: 'We recognised the column by its name, so you came straight here.',
                defaultValue_other: 'We recognised all {{count}} columns by their name, so you came straight here.',
              })}
            </Text>
          )}
        </Stack>
        {headerRow && (
          <Button size='sm' variant='outline' aria-expanded={choosingRow} onClick={() => setChoosingRow(!choosingRow)}>
            {t('members.import.header.change', { defaultValue: 'Change the row with the column names' })}
          </Button>
        )}
        {skipped && (
          <Button size='sm' variant='outline' onClick={skipped.onReview}>
            {t('members.import.header.review_columns', { defaultValue: 'Review the columns' })}
          </Button>
        )}
        {action}
      </Card.Root>
      {headerRow && choosingRow && <HeaderRowPicker table={table} {...headerRow} />}
    </Stack>
  )
}
