import {
  AlertRoot as Alert,
  AlertDescription,
  AlertIndicator,
  Button,
  chakra,
  Flex,
  Stack,
  Table,
  Text,
  VisuallyHidden,
} from '@chakra-ui/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Select } from '~components/Form/Select'
import type { Table as FileTable } from '~components/Spreadsheet/readTable'
import { StatusBadge } from '~components/ui/StatusBadge'
import { MASK_DOTS } from '~components/Memberbase/Members/maskIfNeeded'
import { useMemberFields } from '../fields'
import { type ColumnTarget, isSensitiveHeader } from './autoMatch'
import { MAX_EXTRA_COLUMNS } from './payload'

/** What's missing for an import to work: someone's name, and a way to send them a code. */
const missingRequirements = (targets: ColumnTarget[]) => ({
  name: !targets.includes('name') && !targets.includes('surname'),
  contact: !targets.includes('email') && !targets.includes('phone'),
})

/** Sets a column's target; a field another column had goes to this one, and that column is left out. */
const retarget = (targets: ColumnTarget[], column: number, target: ColumnTarget): ColumnTarget[] =>
  targets.map((current, index) => {
    if (index === column) return target
    if (target !== 'skip' && target !== 'extra' && current === target) return 'skip'
    return current
  })

type MatchStepProps = {
  table: FileTable
  targets: ColumnTarget[]
  /** How many columns we matched by ourselves */
  autoMatched: number
  onChange: (targets: ColumnTarget[]) => void
  onBack: () => void
  onContinue: () => void
}

export const MatchStep = ({ table, targets, autoMatched, onChange, onBack, onContinue }: MatchStepProps) => {
  const { t } = useTranslation()
  const fields = useMemberFields()
  const [tried, setTried] = useState(false)
  const missing = missingRequirements(targets)
  const blocked = missing.name || missing.contact
  const extras = targets.filter((target) => target === 'extra').length

  const skipLabel = t('members.import.match.skip', { defaultValue: 'Don’t import' })
  const extraLabel = t('members.import.match.extra', { defaultValue: 'Keep as extra info' })
  const labelOf = (target: ColumnTarget) =>
    fields.find((field) => field.id === target)?.label ?? (target === 'extra' ? extraLabel : skipLabel)
  // "Keep as extra info" is closed once the limit is reached, unless this column already holds it
  const choicesFor = (target: ColumnTarget) => [
    { value: 'skip', label: skipLabel },
    { value: 'extra', label: extraLabel, isDisabled: target !== 'extra' && extras >= MAX_EXTRA_COLUMNS },
    {
      label: t('members.import.match.fields', { defaultValue: 'Member fields' }),
      options: fields.map((field) => ({ value: field.id, label: field.label })),
    },
  ]

  const preview = (column: number) =>
    table.rows
      .map((row) => row[column])
      .filter(Boolean)
      .slice(0, 3)
      // A password is never shown, not even from the organizer's own file
      .map((value) => (targets[column] === 'password' ? MASK_DOTS : value))

  return (
    <Stack
      as='form'
      gap='5'
      onSubmit={(event) => {
        event.preventDefault()
        setTried(true)
        if (!blocked) onContinue()
      }}
    >
      <Text color='fg.muted'>
        {t('members.import.match.intro', {
          matched: autoMatched,
          total: table.header.length,
          defaultValue: 'We matched {{matched}} of {{total}} columns. Check them, then continue.',
        })}
      </Text>

      <Table.Root variant='outline' size='sm' display={{ base: 'block', md: 'table' }}>
        <Table.Header display={{ base: 'none', md: 'table-header-group' }}>
          <Table.Row>
            <Table.ColumnHeader>
              {t('members.import.match.your_column', { defaultValue: 'Your column' })}
            </Table.ColumnHeader>
            <Table.ColumnHeader minW='64'>
              {t('members.import.match.imported_as', { defaultValue: 'Imported as' })}
            </Table.ColumnHeader>
            <Table.ColumnHeader>
              {t('members.import.match.first_values', { defaultValue: 'First values' })}
            </Table.ColumnHeader>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {table.header.map((header, column) => {
            const target = targets[column]
            // Flagged while it isn't a member field: before keeping it as extra info, and once kept
            const sensitive = (target === 'skip' || target === 'extra') && isSensitiveHeader(header)
            const values = preview(column)
            const selectId = `import-column-${column}`
            const choices = choicesFor(target)
            return (
              <Table.Row key={column} display={{ base: 'block', md: 'table-row' }}>
                <Table.Cell display={{ base: 'block', md: 'table-cell' }}>
                  <Flex align='center' gap='2' wrap='wrap'>
                    {/* ph-no-capture: the column header can be personal ("Jordi's notes") */}
                    <chakra.label htmlFor={selectId} textStyle='body-strong' className='ph-no-capture'>
                      {header}
                    </chakra.label>
                    {sensitive && (
                      <StatusBadge colorPalette='warning'>
                        {t('members.import.match.sensitive', { defaultValue: 'Sensitive?' })}
                      </StatusBadge>
                    )}
                  </Flex>
                </Table.Cell>
                <Table.Cell display={{ base: 'block', md: 'table-cell' }}>
                  <Select
                    inputId={selectId}
                    value={{ value: target, label: labelOf(target) }}
                    options={choices}
                    onChange={(choice: { value: ColumnTarget }) => onChange(retarget(targets, column, choice.value))}
                    isSearchable={false}
                    isClearable={false}
                    menuPortalTarget={document.body}
                    size='sm'
                  />
                </Table.Cell>
                {/* ph-no-capture: the first values are the members' own data */}
                <Table.Cell display={{ base: 'block', md: 'table-cell' }} className='ph-no-capture'>
                  <Text textStyle='body-sm' color='fg.muted' truncate={{ md: true }} overflowWrap='anywhere'>
                    <VisuallyHidden>
                      {t('members.import.match.first_values', { defaultValue: 'First values' })}:{' '}
                    </VisuallyHidden>
                    {values.length
                      ? values.join(' · ')
                      : t('members.import.match.no_values', { defaultValue: 'Empty' })}
                  </Text>
                </Table.Cell>
              </Table.Row>
            )
          })}
        </Table.Body>
      </Table.Root>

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

      {tried && blocked && (
        <Alert role='alert' status='error' layout='compact'>
          <AlertIndicator />
          <AlertDescription>
            {missing.name && missing.contact
              ? t('members.import.match.missing_both', {
                  defaultValue: 'Choose the column with each person’s name, and the one with their email or mobile.',
                })
              : missing.name
                ? t('members.import.match.missing_name', {
                    defaultValue: 'Choose the column with each person’s name (or surname).',
                  })
                : t('members.import.match.missing_contact', {
                    defaultValue:
                      'Choose the column with each person’s email or mobile: that’s where their voting code goes.',
                  })}
          </AlertDescription>
        </Alert>
      )}

      <Flex justify='space-between' gap='3'>
        <Button type='button' variant='outline' onClick={onBack}>
          {t('members.import.back', { defaultValue: 'Back' })}
        </Button>
        <Button type='submit'>{t('members.import.continue', { defaultValue: 'Continue' })}</Button>
      </Flex>
    </Stack>
  )
}
