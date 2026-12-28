import {
  AlertRoot as Alert,
  AlertDescription,
  AlertIndicator,
  Button,
  Card,
  chakra,
  Flex,
  Icon,
  SegmentGroup,
  Stack,
  Table,
  Text,
  VisuallyHidden,
} from '@chakra-ui/react'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Select } from '~components/Form/Select'
import { type DateOrder, normaliseDate, type Table as FileTable } from '~components/Spreadsheet/readTable'
import { SectionHeader } from '~components/ui/SectionHeader'
import { StatusBadge } from '~components/ui/StatusBadge'
import { MASK_DOTS } from '~components/Memberbase/Members/maskIfNeeded'
import type { MemberLabel } from '~src/queries/labels'
import { ForwardIcon, InfoIcon, WarningIcon } from '~theme/icons'
import { useMemberFields } from '../fields'
import { type ColumnTarget, isSensitiveHeader } from './autoMatch'
import { emailDoubt, everyValueHasComma, mostlyCommas, type NameOrder, splitFullName } from './columns'
import { ColumnLabelsPanel } from './ColumnLabelsPanel'
import { columnLabelValues } from './labelPlan'
import { MAX_EXTRA_COLUMNS } from './payload'
import { quotedList } from './quotedList'

const isNameColumn = (target: ColumnTarget) => target === 'name' || target === 'surname'

/** An import needs someone's name: a name, a surname or both in one column. */
const missingName = (targets: ColumnTarget[]) =>
  !targets.some((target) => target === 'fullName' || isNameColumn(target))

/**
 * Sets a column's target; a field another column had goes to this one, and that column is left out.
 * The full name and the name or surname columns take each other's place, so one of them leaves.
 */
const retarget = (targets: ColumnTarget[], column: number, target: ColumnTarget): ColumnTarget[] =>
  targets.map((current, index) => {
    if (index === column) return target
    if (target !== 'skip' && target !== 'extra' && current === target) return 'skip'
    if ((target === 'fullName' && isNameColumn(current)) || (isNameColumn(target) && current === 'fullName'))
      return 'skip'
    return current
  })

/** A two-option segmented control for a choice that changes how the values around it are read. */
const OrderSwitch = <T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
}) => (
  <SegmentGroup.Root
    aria-label={label}
    value={value}
    onValueChange={({ value: next }) => {
      if (next) onChange(next as T)
    }}
  >
    <SegmentGroup.Indicator />
    <SegmentGroup.Items items={options} />
  </SegmentGroup.Root>
)

/** What a labels column needs: the labels that exist, the box's new name, and the values ticked for the column */
export type MatchLabels = {
  labels: MemberLabel[]
  max: number
  newName: string | null
  picked: string[]
  onPickedChange: (picked: string[]) => void
}

type MatchStepProps = {
  table: FileTable
  targets: ColumnTarget[]
  /** How many columns we matched by ourselves */
  autoMatched: number
  /** Which word of a full name comes first */
  nameOrder: NameOrder
  /** Whether the first part of a date is the day */
  dateOrder: DateOrder
  labels: MatchLabels
  onChange: (targets: ColumnTarget[]) => void
  onNameOrderChange: (order: NameOrder) => void
  onDateOrderChange: (order: DateOrder) => void
  onCancel: () => void
  onContinue: () => void
}

export const MatchStep = ({
  table,
  targets,
  autoMatched,
  nameOrder,
  dateOrder,
  labels,
  onChange,
  onNameOrderChange,
  onDateOrderChange,
  onCancel,
  onContinue,
}: MatchStepProps) => {
  const { t, i18n } = useTranslation()
  const fields = useMemberFields()
  const [showFolded, setShowFolded] = useState(false)
  const [dateOpen, setDateOpen] = useState(false)
  // Set when a row is left out: its select unmounts, so the focus moves to the fold row's button
  const [focusFold, setFocusFold] = useState(false)
  const foldButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!focusFold) return
    foldButton.current?.focus()
    setFocusFold(false)
  }, [focusFold])
  const blocked = missingName(targets)
  const imported = targets.filter((target) => target !== 'skip').length
  const extras = targets.filter((target) => target === 'extra').length
  const folded = targets.flatMap((target, column) => (target === 'skip' ? [column] : []))

  const skipLabel = t('members.import.match.skip', { defaultValue: 'Do not import' })
  const extraLabel = t('members.import.match.extra', { defaultValue: 'Keep as extra info' })
  const fullNameLabel = t('members.import.match.full_name', {
    defaultValue: 'First and last name together (split in two)',
  })
  const labelsLabel = t('members.import.match.labels', { defaultValue: 'Labels (you pick the values)' })
  const labelOf = (target: ColumnTarget) =>
    fields.find((field) => field.id === target)?.label ??
    (target === 'extra'
      ? extraLabel
      : target === 'fullName'
        ? fullNameLabel
        : target === 'labels'
          ? labelsLabel
          : skipLabel)
  // "Keep as extra info" is closed once the limit is reached, unless this column already holds it
  const choicesFor = (target: ColumnTarget) => [
    { value: 'skip', label: skipLabel },
    { value: 'extra', label: extraLabel, isDisabled: target !== 'extra' && extras >= MAX_EXTRA_COLUMNS },
    { value: 'fullName', label: fullNameLabel },
    { value: 'labels', label: labelsLabel },
    {
      label: t('members.import.match.fields', { defaultValue: 'Member fields' }),
      options: fields.map((field) => ({ value: field.id, label: field.label })),
    },
  ]

  const columnValues = (column: number) => table.rows.map((row) => row[column] ?? '')

  // The value panel of each labels column, worked out again only when its inputs change, not on every render
  const labelsValuesOf = useMemo(
    () =>
      new Map(
        targets.flatMap((target, column) =>
          target === 'labels'
            ? [
                [
                  column,
                  columnLabelValues(
                    labels.labels,
                    labels.max,
                    table.rows.map((row) => row[column] ?? ''),
                    labels.newName,
                    labels.picked
                  ),
                ] as const,
              ]
            : []
        )
      ),
    [table, targets, labels.labels, labels.max, labels.newName, labels.picked]
  )

  const preview = (column: number) =>
    table.rows
      .map((row) => row[column])
      .filter(Boolean)
      .slice(0, 2)
      .map((value) => {
        // A password is never shown, not even from the organizer's own file
        if (targets[column] === 'password') return MASK_DOTS
        if (targets[column] === 'fullName') {
          const { name, surname } = splitFullName(value, nameOrder)
          return [name && `${name} (${labelOf('name')})`, surname && `${surname} (${labelOf('surname')})`]
            .filter(Boolean)
            .join(', ')
        }
        return value
      })

  // The first value that reads as a date with this order, to show how it is read; failing that, the first
  // year-first date, which the order does not change
  const dateExample = (column: number) => {
    let yearFirst: { value: string; date: Date } | undefined
    for (const value of columnValues(column)) {
      const read = normaliseDate(value, undefined, dateOrder)
      if (!read) continue
      const date = new Date(`${read.date}T00:00:00Z`)
      if (/^\d{4}/.test(value.trim())) {
        yearFirst ??= { value, date }
        continue
      }
      // A swapped reading (12/25 read as the 25th of December) would contradict the sentence
      if (read.dayFirst === (dateOrder === 'dmy')) return { value, date, yearFirst: false }
    }
    return yearFirst && { ...yearFirst, yearFirst: true }
  }

  // An ISO date reads the same either way round, so the order only matters for a value that reads either way
  const orderMatters = (column: number) =>
    columnValues(column).some(
      (value) =>
        !/^\d{4}/.test(value.trim()) &&
        (normaliseDate(value, undefined, 'dmy') !== null || normaliseDate(value, undefined, 'mdy') !== null)
    )

  const formatDate = (date: Date) =>
    date.toLocaleDateString(i18n.resolvedLanguage, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

  const splitNote = (column: number) => {
    if (mostlyCommas(columnValues(column)))
      return t('members.import.match.split_comma', { defaultValue: 'Split at the comma' })
    return nameOrder === 'surname-first'
      ? t('members.import.match.split_first', { defaultValue: 'The first one or two words are the last name(s)' })
      : t('members.import.match.split_last', { defaultValue: 'The last one or two words are the last name(s)' })
  }

  const foldedCopy = t('members.import.match.folded', {
    count: folded.length,
    columns: quotedList(
      t,
      i18n.resolvedLanguage,
      folded.map((column) => table.header[column])
    ),
    defaultValue_one: '{{count}} column is not imported: {{columns}}. Your file is not touched.',
    defaultValue_other: '{{count}} columns are not imported: {{columns}}. Your file is not touched.',
  })

  // One row per column, and under a labels column its value panel: the imported ones, then the fold row, then the
  // left-out ones when shown
  const renderRow = (column: number) => {
    const header = table.header[column]
    const target = targets[column]
    const labelsValues = labelsValuesOf.get(column)
    // Flagged while it isn't a member field: before keeping it as extra info, and once kept
    const sensitive = (target === 'skip' || target === 'extra') && isSensitiveHeader(header)
    const values = preview(column)
    const selectId = `import-column-${column}`
    const choices = choicesFor(target)
    const example = target === 'birthDate' ? dateExample(column) : undefined
    const orderFixed = example?.yearFirst === true && !orderMatters(column)
    return (
      <Fragment key={column}>
        <Table.Row data-skipped={target === 'skip' || undefined} display={{ base: 'block', md: 'table-row' }}>
          <Table.Cell display={{ base: 'block', md: 'table-cell' }}>
            <Flex align='center' gap='2' wrap='wrap'>
              {/* ph-no-capture: the column header can be personal ("Jordi's notes") */}
              <chakra.label htmlFor={selectId} data-name className='ph-no-capture'>
                {header}
              </chakra.label>
              {sensitive && (
                <StatusBadge colorPalette='warning'>
                  {t('members.import.match.sensitive', { defaultValue: 'Sensitive?' })}
                </StatusBadge>
              )}
            </Flex>
          </Table.Cell>
          {/* ph-no-capture: the first values are the members' own data */}
          <Table.Cell display={{ base: 'block', md: 'table-cell' }} className='ph-no-capture'>
            <Stack gap='2'>
              {/* Values wrap, two lines at most, so a long one cannot push the table out of its card */}
              <Text textStyle='body-sm' data-values overflowWrap='anywhere' lineClamp='2'>
                <VisuallyHidden>
                  {t('members.import.match.first_values', { defaultValue: 'First values' })}:{' '}
                </VisuallyHidden>
                {values.length ? values.join(' · ') : t('members.import.match.no_values', { defaultValue: 'Empty' })}
              </Text>
              {target === 'email' && emailDoubt(columnValues(column)) && (
                <Flex align='flex-start' gap='1.5'>
                  <Icon as={WarningIcon} color='fg.warning' flexShrink={0} aria-hidden />
                  <Text textStyle='body-sm' color='fg.warning'>
                    {t('members.import.match.email_doubt', {
                      defaultValue: 'These values don’t look like emails. Is this the right column?',
                    })}
                  </Text>
                </Flex>
              )}
              {target === 'birthDate' && (
                <Stack gap='2'>
                  <Flex align='center' gap='2' wrap='wrap'>
                    <Text textStyle='body-sm' color='fg.muted'>
                      {!example &&
                        t('members.import.match.date_unread', {
                          defaultValue: 'We couldn’t read a date in this column.',
                        })}
                      {example?.yearFirst &&
                        t('members.import.match.date_read_ymd', {
                          example: example.value,
                          date: formatDate(example.date),
                          defaultValue: 'We read year, month and day: “{{example}}” is {{date}}.',
                        })}
                      {example &&
                        !example.yearFirst &&
                        (dateOrder === 'mdy'
                          ? t('members.import.match.date_read_mdy', {
                              example: example.value,
                              date: formatDate(example.date),
                              defaultValue: 'We read month, day and year: “{{example}}” is {{date}}.',
                            })
                          : t('members.import.match.date_read_dmy', {
                              example: example.value,
                              date: formatDate(example.date),
                              defaultValue: 'We read day, month and year: “{{example}}” is {{date}}.',
                            }))}
                    </Text>
                    {!orderFixed && (
                      <Button variant='text-action' aria-expanded={dateOpen} onClick={() => setDateOpen(!dateOpen)}>
                        {example
                          ? t('members.import.match.date_change', { defaultValue: 'Change the order' })
                          : t('members.import.match.date_swap', { defaultValue: 'Try the other order' })}
                      </Button>
                    )}
                  </Flex>
                  {dateOpen && !orderFixed && (
                    <Flex align='center' gap='3' wrap='wrap'>
                      <Text textStyle='body-sm' color='fg.muted'>
                        {t('members.import.match.date_order', {
                          defaultValue: 'How are the dates in your file?',
                        })}
                      </Text>
                      <OrderSwitch
                        label={t('members.import.match.date_order_label', {
                          defaultValue: 'Order of the date parts',
                        })}
                        options={[
                          {
                            value: 'dmy',
                            label: t('members.import.match.date_dmy', { defaultValue: 'Day, month, year' }),
                          },
                          {
                            value: 'mdy',
                            label: t('members.import.match.date_mdy', { defaultValue: 'Month, day, year' }),
                          },
                        ]}
                        value={dateOrder}
                        onChange={onDateOrderChange}
                      />
                    </Flex>
                  )}
                </Stack>
              )}
            </Stack>
          </Table.Cell>
          <Table.Cell display={{ base: 'none', md: 'table-cell' }}>
            <Icon as={ForwardIcon} color='fg.faint' aria-hidden />
          </Table.Cell>
          <Table.Cell display={{ base: 'block', md: 'table-cell' }}>
            <Stack gap='2'>
              <Select
                inputId={selectId}
                value={{ value: target, label: labelOf(target) }}
                options={choices}
                onChange={(choice: { value: ColumnTarget }) => {
                  onChange(retarget(targets, column, choice.value))
                  if (choice.value === 'skip') setFocusFold(true)
                }}
                isSearchable={false}
                isClearable={false}
                menuPortalTarget={document.body}
                size='sm'
              />
              {target === 'fullName' && (
                <Stack gap='2'>
                  <Text textStyle='body-sm' color='fg.muted'>
                    {splitNote(column)}
                  </Text>
                  {!everyValueHasComma(columnValues(column)) && (
                    <OrderSwitch
                      label={t('members.import.match.name_order', { defaultValue: 'Which word comes first' })}
                      options={[
                        {
                          value: 'name-first',
                          label: t('members.import.match.name_first', { defaultValue: 'First name first' }),
                        },
                        {
                          value: 'surname-first',
                          label: t('members.import.match.surname_first', { defaultValue: 'Last name first' }),
                        },
                      ]}
                      value={nameOrder}
                      onChange={onNameOrderChange}
                    />
                  )}
                  <Button
                    variant='text-action'
                    alignSelf='flex-start'
                    onClick={() => onChange(retarget(targets, column, 'name'))}
                  >
                    {t('members.import.match.single_field', { defaultValue: 'A single field' })}
                  </Button>
                </Stack>
              )}
            </Stack>
          </Table.Cell>
        </Table.Row>
        {labelsValues && (
          <Table.Row display={{ base: 'block', md: 'table-row' }}>
            <Table.Cell colSpan={4} display={{ base: 'block', md: 'table-cell' }}>
              <ColumnLabelsPanel
                max={labels.max}
                column={labelsValues}
                picked={labels.picked}
                onChange={labels.onPickedChange}
              />
            </Table.Cell>
          </Table.Row>
        )}
      </Fragment>
    )
  }

  return (
    <Stack
      as='form'
      gap='5'
      onSubmit={(event) => {
        event.preventDefault()
        if (!blocked) onContinue()
      }}
    >
      <Card.Root variant='frame'>
        <Card.Header>
          <SectionHeader
            title={t('members.import.match.title', {
              count: imported,
              defaultValue_one: '{{count}} column is imported',
              defaultValue_other: '{{count}} columns are imported',
            })}
            description={
              autoMatched === table.header.length
                ? t('members.import.match.all_matched', { defaultValue: 'We recognised them all by their name.' })
                : t('members.import.match.intro', {
                    matched: autoMatched,
                    total: table.header.length,
                    defaultValue: 'We matched {{matched}} of {{total}} columns. Check them, then continue.',
                  })
            }
          />
        </Card.Header>

        <Table.Root variant='outline' size='sm' display={{ base: 'block', md: 'table' }}>
          <Table.Header display={{ base: 'none', md: 'table-header-group' }}>
            <Table.Row>
              <Table.ColumnHeader>
                {t('members.import.match.your_column', { defaultValue: 'Your column' })}
              </Table.ColumnHeader>
              <Table.ColumnHeader>
                {t('members.import.match.first_values', { defaultValue: 'First values' })}
              </Table.ColumnHeader>
              <Table.ColumnHeader />
              <Table.ColumnHeader minW='96'>
                {t('members.import.match.imported_as', { defaultValue: 'Imported as' })}
              </Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          <Table.Body display={{ base: 'block', md: 'table-row-group' }}>
            {table.header.map((_, column) => (targets[column] !== 'skip' ? renderRow(column) : null))}
            {folded.length > 0 && (
              <Table.Row display={{ base: 'block', md: 'table-row' }}>
                <Table.Cell colSpan={4} display={{ base: 'block', md: 'table-cell' }}>
                  <Flex align='center' gap='3' wrap='wrap'>
                    <Icon as={InfoIcon} color='fg.muted' flexShrink={0} aria-hidden />
                    <Text textStyle='body-sm' color='fg.muted' flex='1' minW='0' className='ph-no-capture'>
                      {foldedCopy}
                    </Text>
                    <Button
                      ref={foldButton}
                      size='sm'
                      variant='outline'
                      aria-expanded={showFolded}
                      onClick={() => setShowFolded(!showFolded)}
                    >
                      {showFolded
                        ? t('members.import.match.hide_folded', {
                            count: folded.length,
                            defaultValue_one: 'Hide it',
                            defaultValue_other: 'Hide them',
                          })
                        : t('members.import.match.show_folded', {
                            count: folded.length,
                            defaultValue_one: 'Show it',
                            defaultValue_other: 'Show them',
                          })}
                    </Button>
                  </Flex>
                </Table.Cell>
              </Table.Row>
            )}
            {showFolded && folded.map(renderRow)}
          </Table.Body>
        </Table.Root>
      </Card.Root>

      {targets.some((target, column) => target === 'extra' && isSensitiveHeader(table.header[column])) && (
        <Alert status='warning' layout='compact'>
          <AlertIndicator />
          <AlertDescription>
            {t('members.import.match.sensitive_kept', {
              defaultValue:
                'Some columns you keep look like health, bank or private notes. Keep them only if you need them for your votes.',
            })}
          </AlertDescription>
        </Alert>
      )}

      <Card.Root variant='section' size='sm' gap='3'>
        <Flex direction={{ base: 'column-reverse', md: 'row' }} justify='flex-end' gap='3'>
          <Button type='button' variant='ghost' onClick={onCancel}>
            {t('actions.cancel', { defaultValue: 'Cancel' })}
          </Button>
          <Button
            type='submit'
            variant={blocked ? 'off' : undefined}
            aria-disabled={blocked || undefined}
            aria-describedby={blocked ? 'import-match-why' : undefined}
          >
            {t('members.import.match.continue', { defaultValue: 'Continue: check the members' })}
            <Icon as={ForwardIcon} />
          </Button>
        </Flex>
        {blocked && (
          <Text id='import-match-why' role='alert' textStyle='body-sm' color='fg.error' textAlign={{ md: 'end' }}>
            {t('members.import.match.missing_name', {
              defaultValue: 'To continue, choose which column has the name.',
            })}
          </Text>
        )}
      </Card.Root>
    </Stack>
  )
}
